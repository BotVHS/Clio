/** CSS de l'editor de documents (full, capçalera/peu, paginació, imatges, taules, cerca…). */
export const WORD_EDITOR_CSS = `
.word-sheet{position:relative;box-sizing:border-box;color:#000}
.word-sheet.is-print{box-shadow:0 1px 3px rgba(0,0,0,.12),0 6px 22px rgba(0,0,0,.10)}
.word-sheet.is-web{padding:40px 56px 80px;min-height:calc(100vh - 220px);border:1px solid var(--tw-border,#e5e7eb);border-radius:6px}
@media (max-width:640px){.word-sheet.is-web{padding:18px 16px 60px;border:0;border-radius:0}}
.word-doc .ProseMirror{outline:none;position:relative;min-height:60px;caret-color:#000}
.word-doc .ProseMirror ::selection{background:rgba(43,87,154,.25)}
.word-doc .ProseMirror .is-empty::before,.word-doc .ProseMirror .is-editor-empty::before{content:attr(data-placeholder);float:left;height:0;pointer-events:none;color:#9aa0a6}
.word-doc .ProseMirror-selectednode{outline:2px solid var(--office-accent)}
.word-page-break{position:relative;height:16px;margin:4px 0;cursor:default}
.word-page-break::before{content:"";position:absolute;left:0;right:0;top:50%;border-top:1px dashed #9aa5b1}
.word-page-break::after{content:"Salt de pàgina";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:#fff;padding:0 8px;font:500 10.5px system-ui,sans-serif;color:#7b8794;letter-spacing:.02em}
.word-page-break.ProseMirror-selectednode{outline:none}
.word-page-break.ProseMirror-selectednode::before{border-top-color:var(--office-accent)}
.is-print .word-page-break{height:0;margin:0}
.is-print:not(.show-marks) .word-page-break::before,.is-print:not(.show-marks) .word-page-break::after{display:none}
.is-print.show-marks .word-page-break{height:14px;margin-top:-14px}
.word-page-spacer{position:relative;user-select:none;-webkit-user-select:none;clear:both}
.wps-fill,.wps-head{position:relative}
.wps-gap{position:relative;background:#e9ebee;margin:0 -14px;box-shadow:inset 0 8px 8px -8px rgba(0,0,0,.22),inset 0 -8px 8px -8px rgba(0,0,0,.22)}
.wps-gap span{display:none}
.wps-hf{position:absolute;opacity:.55;cursor:pointer;overflow:hidden}
.wps-hf:hover{opacity:.85;outline:1px dashed #b6c2d1}
.word-doc .wps-hf p{margin:0}
.word-hf{position:absolute;z-index:2;min-height:18px;opacity:.6;transition:opacity .15s}
.word-hf:hover{opacity:.9;outline:1px dashed #b6c2d1;outline-offset:2px}
.word-hf.is-active{opacity:1;outline:1px dashed var(--office-accent);outline-offset:2px}
.word-hf.is-active::before{content:attr(data-label);position:absolute;left:-3px;font:600 10px system-ui,sans-serif;color:#fff;background:var(--office-accent);padding:1px 7px;border-radius:3px;white-space:nowrap}
.word-hf-header.is-active::before{bottom:calc(100% + 4px)}
.word-hf-footer.is-active::before{top:calc(100% + 4px)}
.word-hf .ProseMirror,.word-hf-web .ProseMirror{outline:none;min-height:18px}
.word-doc .word-hf .ProseMirror p,.word-doc .word-hf-web .ProseMirror p{margin:0}
.word-hf-web{position:relative;padding:6px 0;border-bottom:1px dashed #d0d7de;opacity:.75}
.word-hf-web.mt-16{border-bottom:0;border-top:1px dashed #d0d7de}
.word-doc span[data-type="page-number"],.word-doc span[data-type="page-count"]{background:rgba(43,87,154,.1);border-radius:2px;padding:0 2px}
.word-doc span[data-type="page-number"]::after,.word-doc span[data-type="page-count"]::after{content:"#"}
.word-doc .wps-hf span[data-type]::after{content:attr(data-n)}
.word-doc .wps-hf span[data-type="page-number"],.word-doc .wps-hf span[data-type="page-count"]{background:none;padding:0}
.word-hf span[data-type="page-number"]::after,.word-hf-web span[data-type="page-number"]::after{content:var(--pn,"1")}
.word-hf span[data-type="page-count"]::after,.word-hf-web span[data-type="page-count"]::after{content:var(--pc,"1")}
.show-marks span[data-type="tab"]{position:relative}
.show-marks span[data-type="tab"]::before{content:"→";position:absolute;left:2px;color:#7b8794;font-size:.85em}
.show-marks .wm-space{background-image:radial-gradient(circle,#7b8794 .9px,transparent 1.2px);background-position:center;background-repeat:no-repeat}
.show-marks .wm-nbsp{background-image:radial-gradient(circle,#c2410c 1px,transparent 1.3px);background-position:center;background-repeat:no-repeat}
.show-marks .ProseMirror p::after,.show-marks .ProseMirror h1::after,.show-marks .ProseMirror h2::after,.show-marks .ProseMirror h3::after,.show-marks .ProseMirror h4::after,.show-marks .ProseMirror h5::after,.show-marks .ProseMirror h6::after{content:"¶";color:#9aa5b1;margin-left:2px;font-weight:400;font-style:normal}
.word-search-hit{background:#fde68a;border-radius:1px}
.word-search-current{background:#f59e0b;box-shadow:0 0 0 1px #d97706}
.word-img{position:relative;display:inline-block;line-height:0;max-width:100%;vertical-align:bottom}
.word-img img{max-width:100%;height:auto;display:inline-block}
.word-img[data-align="float-left"]{float:left;margin:2pt 10pt 6pt 0}
.word-img[data-align="float-right"]{float:right;margin:2pt 0 6pt 10pt}
.word-img.is-selected img{outline:2px solid var(--office-accent);outline-offset:1px}
.word-img-handle{display:none;position:absolute;width:11px;height:11px;background:#fff;border:1.5px solid var(--office-accent);border-radius:2px;z-index:3;touch-action:none}
.ProseMirror[contenteditable="true"] .word-img.is-selected .word-img-handle{display:block}
.word-img-nw{left:-6px;top:-6px;cursor:nwse-resize}.word-img-ne{right:-6px;top:-6px;cursor:nesw-resize}
.word-img-sw{left:-6px;bottom:-6px;cursor:nesw-resize}.word-img-se{right:-6px;bottom:-6px;cursor:nwse-resize}
.word-doc .tableWrapper{overflow-x:auto;margin:0 0 8pt;max-width:100%}
.word-doc .tableWrapper table{margin:0}
.word-doc .column-resize-handle{position:absolute;right:-2px;top:0;bottom:-2px;width:4px;background:var(--office-accent);pointer-events:none;z-index:4}
.word-doc .resize-cursor{cursor:col-resize}
.word-doc .selectedCell::after{content:"";position:absolute;inset:0;background:rgba(43,87,154,.14);pointer-events:none}
.word-doc .word-toc{border:1px dashed transparent;border-radius:3px;padding:2px 4px;margin-left:-5px;margin-right:-5px}
.word-doc .word-toc:hover{border-color:#c3ccd6}
.word-doc ul[data-type="taskList"] input[type="checkbox"]{width:14px;height:14px;accent-color:var(--office-accent);cursor:pointer}
.word-footnotes{margin-top:24pt;border-top:1px solid #bdbdbd;padding-top:6pt;font-size:9pt;line-height:1.3;color:#333;width:40%;min-width:220px}
.word-footnotes ol{margin:0;padding-left:16pt}
.word-watermark{position:absolute;left:0;right:0;display:flex;align-items:center;justify-content:center;pointer-events:none;overflow:hidden;z-index:1}
.word-watermark span{transform:rotate(-45deg);font-weight:700;font-family:Calibri,Arial,sans-serif;color:rgba(0,0,0,.075);white-space:nowrap;letter-spacing:.02em}
.word-painting .word-doc .ProseMirror{cursor:copy}
.word-doc a{cursor:text}
.word-doc a:hover{text-decoration-thickness:2px}
.word-bubble button{flex-shrink:0}
`;
