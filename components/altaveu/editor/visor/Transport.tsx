"use client";

/**
 * Transport (docs/altaveu/revisio-ui.md §3.1): codi de temps mono, botons
 * d'icona uniformes de 28 px (el play no és un cercle), bucle, velocitat i,
 * a la dreta, fotograma de comprovació i previsualització exacta.
 */

import { useEffect, useRef, useState } from "react";
import { ChevronFirst, ChevronLast, Pause, Play, Repeat, StepBack, StepForward, ScanEye, Clapperboard } from "lucide-react";
import { useEditor, useEstatReproductor } from "../EditorContext";
import type { Reproductor } from "../../motor/Reproductor";
import { formatTC, tempsLlegible } from "../format";
import { BotoIcona, ItemMenu, Menu, FOCUS } from "../ui";

const RATES = [0.25, 0.5, 1, 1.5, 2];

export function Transport({ onComprovacio, onExacta, compacte }: { onComprovacio?: () => void; onExacta?: () => void; compacte?: boolean }) {
  const { rep } = useEditor();
  const estat = useEstatReproductor(rep);
  const [menuRate, setMenuRate] = useState(false);
  const durada = rep.durada;
  const mida = compacte ? 40 : 28;
  return (
    <div className={`${compacte ? "h-44 px-6" : "h-36 px-10"} bg-studio-1 border-t border-studio-line flex items-center gap-8 shrink-0`}>
      <div className="flex-1 min-w-0 flex items-baseline gap-4 whitespace-nowrap overflow-hidden" aria-live="off">
        <CodiTemps rep={rep} />
        {!compacte && <span className="font-mono tabular-nums text-[13px] text-studio-text-3 hidden min-[1180px]:inline">/ {formatTC(durada)}</span>}
      </div>
      <div className="flex items-center gap-2">
        {!compacte && <BotoIcona icona={ChevronFirst} label="Ves a l'inici" drecera="Inici" mida={28} onClick={() => rep.seek(0)} />}
        <BotoIcona icona={StepBack} label="Fotograma anterior" drecera="←" mida={mida as 28 | 40} onClick={() => rep.pas(-1)} />
        <BotoIcona
          icona={estat.reproduint ? Pause : Play}
          label={estat.reproduint ? "Pausa" : "Reprodueix"}
          drecera="Espai"
          mida={mida as 28 | 40}
          ple
          actiu={estat.reproduint}
          onClick={() => rep.alterna()}
        />
        <BotoIcona icona={StepForward} label="Fotograma següent" drecera="→" mida={mida as 28 | 40} onClick={() => rep.pas(1)} />
        {!compacte && <BotoIcona icona={ChevronLast} label="Ves al final" drecera="Fi" mida={28} onClick={() => rep.seek(durada)} />}
      </div>
      <div className="flex-1 min-w-0 flex items-center justify-end gap-2">
        {!compacte && (
          <>
            <BotoIcona
              icona={Repeat}
              label="Bucle"
              drecera="L"
              commuta
              actiu={estat.bucle}
              mida={28}
              onClick={() => rep.setBucle(estat.bucle ? null : { de: 0, a: durada })}
            />
            <div className="relative">
              <button
                type="button"
                title="Velocitat de previsualització"
                aria-haspopup="menu"
                aria-expanded={menuRate}
                onClick={() => setMenuRate((m) => !m)}
                className={`h-28 px-6 rounded-[4px] font-mono text-[11px] text-studio-text-2 hover:text-studio-text hover:bg-studio-4 ${FOCUS}`}
              >
                {String(estat.rate).replace(".", ",")}×
              </button>
              {menuRate && (
                <Menu onTanca={() => setMenuRate(false)} className="bottom-[32px] right-0 min-w-[96px]" label="Velocitat">
                  {RATES.map((r) => (
                    <ItemMenu
                      key={r}
                      actiu={r === estat.rate}
                      onClick={() => {
                        rep.setRate(r);
                        setMenuRate(false);
                      }}
                    >
                      <span className="font-mono">{String(r).replace(".", ",")}×</span>
                    </ItemMenu>
                  ))}
                </Menu>
              )}
            </div>
            <span className="w-1 h-16 bg-studio-line mx-4" aria-hidden />
            {onComprovacio && <BotoIcona icona={ScanEye} label="Fotograma de comprovació" mida={28} onClick={onComprovacio} />}
            {onExacta && <BotoIcona icona={Clapperboard} label="Previsualització exacta" mida={28} onClick={onExacta} />}
          </>
        )}
        {compacte && <span className="font-mono tabular-nums text-[12px] text-studio-text-3">{formatTC(durada)}</span>}
      </div>
    </div>
  );
}

/**
 * Codi de temps del capçal: s'escriu directament al DOM des del Reproductor
 * (rendiment: abans re-renderitzava tot el transport 30 vegades per segon).
 */
function CodiTemps({ rep }: { rep: Reproductor }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let darrer = "";
    return rep.subscriu((t) => {
      const el = ref.current;
      if (!el) return;
      const txt = formatTC(t);
      if (txt === darrer) return;
      darrer = txt;
      const n = el.firstChild;
      if (n && n.nodeType === Node.TEXT_NODE) n.nodeValue = txt;
      else el.textContent = txt;
      el.setAttribute("aria-label", `Capçal ${tempsLlegible(t)}`);
    });
  }, [rep]);
  return (
    <span ref={ref} className="font-mono tabular-nums text-[13px] font-medium text-studio-text" aria-label={`Capçal ${tempsLlegible(rep.t)}`}>
      {formatTC(rep.t)}
    </span>
  );
}
