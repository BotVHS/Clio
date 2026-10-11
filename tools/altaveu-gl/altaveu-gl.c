/*
 * altaveu-gl — renderitzador GLSL per CPU d'Altaveu (paquet P6, v3).
 *
 * Executa el MATEIX fragment shader que la previsualització de l'editor
 * (WebGL2 / GLSL ES 3.00) sobre fotogrames RGBA llegits per stdin i n'escriu
 * el resultat per stdout. Sense X, sense GPU: EGL «surfaceless» (Mesa) amb
 * llvmpipe (GALLIUM_DRIVER=llvmpipe, LIBGL_ALWAYS_SOFTWARE=1).
 * Recerca i mesures: docs/altaveu/biblioteca-efectes.md §3-§4.
 *
 * Compilació:  gcc -O2 -o altaveu-gl altaveu-gl.c -lEGL -lGLESv2
 *
 * Ús:
 *   altaveu-gl --w W --h H --frag shader.frag [--mode transicio|efecte]
 *              [--n N] [--fps F] [--progres P0:P1] [--t0 T]
 *              [-u nom=v1[,v2[,v3[,v4]]]]...  [--comprova] [--info]
 *
 *   transicio: cada fotograma d'entrada és un bloc RGBA de W×2H (A a dalt,
 *              B a baix: `[a][b]vstack,format=rgba`); uniforms u_a, u_b,
 *              `progress` = P0 + (P1−P0)·i/N (convenció d'xfade: el darrer
 *              fotograma no arriba a 1).
 *   efecte:    cada fotograma és W×H; uniform u_tex, `u_temps` = T + i/F,
 *              `u_fotograma` = i.
 *   Sempre: u_res = (W, H). Els uniforms -u són floats (1-4 components).
 *   Sortida: W×H RGBA per fotograma (fila 0 = dalt, com l'entrada).
 *   --comprova: compila el shader, dibuixa un fotograma de prova i surt.
 *   --info: escriu GL_RENDERER / GL_VERSION a stderr.
 *
 * Codis de sortida: 0 correcte · 2 arguments · 3 EGL/GL · 4 shader · 5 E/S.
 * Llicència: MIT (Clio).
 */

#define _GNU_SOURCE
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>
#include <errno.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#ifndef EGL_PLATFORM_SURFACELESS_MESA
#define EGL_PLATFORM_SURFACELESS_MESA 0x31DD
#endif

#define MAX_UNIFORMS 64

typedef struct {
  char nom[64];
  int n;
  float v[4];
} Uniform;

static void falla(int codi, const char *msg, const char *det) {
  fprintf(stderr, "altaveu-gl: %s%s%s\n", msg, det ? ": " : "", det ? det : "");
  exit(codi);
}

static char *llegeixFitxer(const char *cami) {
  FILE *f = fopen(cami, "rb");
  if (!f) falla(2, "no es pot obrir el shader", cami);
  if (fseek(f, 0, SEEK_END) != 0) falla(5, "fseek", cami);
  long n = ftell(f);
  if (n < 0 || n > 4 * 1024 * 1024) falla(2, "shader massa gran", cami);
  rewind(f);
  char *buf = malloc((size_t)n + 1);
  if (!buf) falla(5, "memòria", NULL);
  if (fread(buf, 1, (size_t)n, f) != (size_t)n) falla(5, "lectura del shader", cami);
  buf[n] = 0;
  fclose(f);
  return buf;
}

/* Llegeix exactament n bytes; retorna 0 si EOF net abans del primer byte, 1 si complet. */
static int llegeixTot(uint8_t *buf, size_t n) {
  size_t llegit = 0;
  while (llegit < n) {
    ssize_t r = read(0, buf + llegit, n - llegit);
    if (r == 0) {
      if (llegit == 0) return 0;
      falla(5, "fotograma d'entrada incomplet", NULL);
    }
    if (r < 0) {
      if (errno == EINTR) continue;
      falla(5, "lectura de stdin", strerror(errno));
    }
    llegit += (size_t)r;
  }
  return 1;
}

static void escriuTot(const uint8_t *buf, size_t n) {
  size_t escrit = 0;
  while (escrit < n) {
    ssize_t r = write(1, buf + escrit, n - escrit);
    if (r < 0) {
      if (errno == EINTR) continue;
      falla(5, "escriptura a stdout", strerror(errno));
    }
    escrit += (size_t)r;
  }
}

static GLuint compila(GLenum tipus, const char *font) {
  GLuint s = glCreateShader(tipus);
  glShaderSource(s, 1, &font, NULL);
  glCompileShader(s);
  GLint ok = 0;
  glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    char log[4096];
    glGetShaderInfoLog(s, sizeof log, NULL, log);
    falla(4, tipus == GL_VERTEX_SHADER ? "error al vertex shader" : "error al fragment shader", log);
  }
  return s;
}

static GLuint textura(int w, int h) {
  GLuint t;
  glGenTextures(1, &t);
  glBindTexture(GL_TEXTURE_2D, t);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
  return t;
}

static void posaUniform(GLuint prog, const char *nom, int n, const float *v) {
  GLint l = glGetUniformLocation(prog, nom);
  if (l < 0) return; /* el compilador l'ha eliminat o no existeix: no és un error */
  switch (n) {
    case 1: glUniform1f(l, v[0]); break;
    case 2: glUniform2f(l, v[0], v[1]); break;
    case 3: glUniform3f(l, v[0], v[1], v[2]); break;
    default: glUniform4f(l, v[0], v[1], v[2], v[3]); break;
  }
}

static const char *VS =
    "#version 300 es\n"
    "void main() {\n"
    "  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));\n"
    "  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);\n"
    "}\n";

int main(int argc, char **argv) {
  int W = 0, H = 0, N = 0, comprova = 0, info = 0, efecte = 0;
  double fps = 30, t0 = 0, p0 = 0, p1 = 1;
  const char *frag = NULL;
  Uniform us[MAX_UNIFORMS];
  int nu = 0;
  signal(SIGPIPE, SIG_IGN);

  for (int i = 1; i < argc; i++) {
    const char *a = argv[i];
    const char *v = i + 1 < argc ? argv[i + 1] : NULL;
#define SEG() do { if (!v) falla(2, "falta el valor de", a); i++; } while (0)
    if (!strcmp(a, "--w")) { SEG(); W = atoi(v); }
    else if (!strcmp(a, "--h")) { SEG(); H = atoi(v); }
    else if (!strcmp(a, "--n")) { SEG(); N = atoi(v); }
    else if (!strcmp(a, "--fps")) { SEG(); fps = atof(v); }
    else if (!strcmp(a, "--t0")) { SEG(); t0 = atof(v); }
    else if (!strcmp(a, "--frag")) { SEG(); frag = v; }
    else if (!strcmp(a, "--mode")) { SEG(); efecte = !strcmp(v, "efecte"); }
    else if (!strcmp(a, "--progres")) { SEG(); if (sscanf(v, "%lf:%lf", &p0, &p1) != 2) falla(2, "--progres P0:P1", v); }
    else if (!strcmp(a, "--comprova")) comprova = 1;
    else if (!strcmp(a, "--info")) info = 1;
    else if (!strcmp(a, "-u")) {
      SEG();
      if (nu >= MAX_UNIFORMS) falla(2, "massa uniforms", NULL);
      const char *eq = strchr(v, '=');
      if (!eq || eq == v || (size_t)(eq - v) >= sizeof us[nu].nom) falla(2, "uniform no vàlid", v);
      memcpy(us[nu].nom, v, (size_t)(eq - v));
      us[nu].nom[eq - v] = 0;
      us[nu].n = sscanf(eq + 1, "%f,%f,%f,%f", &us[nu].v[0], &us[nu].v[1], &us[nu].v[2], &us[nu].v[3]);
      if (us[nu].n < 1) falla(2, "valor d'uniform no vàlid", v);
      nu++;
    } else falla(2, "argument desconegut", a);
#undef SEG
  }
  if (W < 2 || H < 2 || W > 8192 || H > 8192) falla(2, "mida no vàlida (--w, --h)", NULL);
  if (!frag && !info) falla(2, "falta --frag", NULL);
  if (fps <= 0) fps = 30;

  /* ── EGL surfaceless + GLES 3 ── */
  PFNEGLGETPLATFORMDISPLAYEXTPROC getDisplay = (PFNEGLGETPLATFORMDISPLAYEXTPROC)eglGetProcAddress("eglGetPlatformDisplayEXT");
  EGLDisplay d = getDisplay ? getDisplay(EGL_PLATFORM_SURFACELESS_MESA, EGL_DEFAULT_DISPLAY, NULL) : EGL_NO_DISPLAY;
  if (d == EGL_NO_DISPLAY) falla(3, "no hi ha display EGL surfaceless (Mesa)", NULL);
  if (!eglInitialize(d, NULL, NULL)) falla(3, "eglInitialize", NULL);
  EGLint ca[] = {EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT, EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_NONE};
  EGLConfig cfg = NULL;
  EGLint nc = 0;
  eglChooseConfig(d, ca, &cfg, 1, &nc);
  if (!eglBindAPI(EGL_OPENGL_ES_API)) falla(3, "eglBindAPI", NULL);
  EGLint xa[] = {EGL_CONTEXT_MAJOR_VERSION, 3, EGL_NONE};
  EGLContext ctx = eglCreateContext(d, nc ? cfg : (EGLConfig)0, EGL_NO_CONTEXT, xa);
  if (ctx == EGL_NO_CONTEXT) falla(3, "eglCreateContext (GLES 3)", NULL);
  if (!eglMakeCurrent(d, EGL_NO_SURFACE, EGL_NO_SURFACE, ctx)) falla(3, "eglMakeCurrent", NULL);
  if (info) fprintf(stderr, "GL_RENDERER=%s\nGL_VERSION=%s\n", glGetString(GL_RENDERER), glGetString(GL_VERSION));
  if (!frag) return 0;

  /* ── Programa ── */
  char *fs = llegeixFitxer(frag);
  GLuint prog = glCreateProgram();
  glAttachShader(prog, compila(GL_VERTEX_SHADER, VS));
  glAttachShader(prog, compila(GL_FRAGMENT_SHADER, fs));
  glLinkProgram(prog);
  GLint ok = 0;
  glGetProgramiv(prog, GL_LINK_STATUS, &ok);
  if (!ok) {
    char log[4096];
    glGetProgramInfoLog(prog, sizeof log, NULL, log);
    falla(4, "error d'enllaç", log);
  }
  glUseProgram(prog);
  GLuint vao;
  glGenVertexArrays(1, &vao);
  glBindVertexArray(vao);

  /* ── FBO i textures ── */
  GLuint fbo, rb;
  glGenFramebuffers(1, &fbo);
  glBindFramebuffer(GL_FRAMEBUFFER, fbo);
  glGenRenderbuffers(1, &rb);
  glBindRenderbuffer(GL_RENDERBUFFER, rb);
  glRenderbufferStorage(GL_RENDERBUFFER, GL_RGBA8, W, H);
  glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, rb);
  if (glCheckFramebufferStatus(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE) falla(3, "FBO incomplet", NULL);
  glViewport(0, 0, W, H);
  glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
  glPixelStorei(GL_PACK_ALIGNMENT, 1);

  GLuint ta = textura(W, H);
  GLuint tb = efecte ? 0 : textura(W, H);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, ta);
  if (!efecte) {
    glActiveTexture(GL_TEXTURE1);
    glBindTexture(GL_TEXTURE_2D, tb);
  }
  GLint l;
  if ((l = glGetUniformLocation(prog, efecte ? "u_tex" : "u_a")) >= 0) glUniform1i(l, 0);
  if (!efecte && (l = glGetUniformLocation(prog, "u_b")) >= 0) glUniform1i(l, 1);
  float res[2] = {(float)W, (float)H};
  posaUniform(prog, "u_res", 2, res);
  float texel[2] = {1.0f / W, 1.0f / H};
  posaUniform(prog, "u_texel", 2, texel);
  float u1 = 1.0f;
  posaUniform(prog, "u_escala", 1, &u1);
  for (int i = 0; i < nu; i++) posaUniform(prog, us[i].nom, us[i].n, us[i].v);

  size_t midaQ = (size_t)W * H * 4;
  size_t midaEnt = efecte ? midaQ : midaQ * 2;
  uint8_t *ent = malloc(midaEnt);
  uint8_t *sort = malloc(midaQ);
  if (!ent || !sort) falla(5, "memòria", NULL);

  for (long i = 0;; i++) {
    if (comprova) {
      if (i > 0) break;
      memset(ent, 128, midaEnt);
    } else if (!llegeixTot(ent, midaEnt)) break;
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, ta);
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, ent);
    if (!efecte) {
      glActiveTexture(GL_TEXTURE1);
      glBindTexture(GL_TEXTURE_2D, tb);
      glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, ent + midaQ);
      float p = (float)(N > 0 ? p0 + (p1 - p0) * (double)i / (double)N : p0);
      posaUniform(prog, "progress", 1, &p);
    } else {
      float t = (float)(t0 + (double)i / fps);
      float fi = (float)i;
      posaUniform(prog, "u_temps", 1, &t);
      posaUniform(prog, "u_fotograma", 1, &fi);
    }
    glDrawArrays(GL_TRIANGLES, 0, 3);
    glReadPixels(0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, sort);
    GLenum err = glGetError();
    if (err != GL_NO_ERROR) {
      char det[32];
      snprintf(det, sizeof det, "0x%04x", err);
      falla(3, "error de GL", det);
    }
    if (!comprova) escriuTot(sort, midaQ);
  }
  free(ent);
  free(sort);
  free(fs);
  eglDestroyContext(d, ctx);
  eglTerminate(d);
  return 0;
}
