// @ts-check
/**
 * Capa de protocolo serie del configurador dis+ / EpE.
 *
 * Módulo PURO: sin DOM, sin variables globales, sin I/O. Solo construye y parsea
 * las cadenas de texto que se intercambian con el firmware (Arduino Pro Micro /
 * nRF52840) por USB (Web Serial) o BLE (Nordic UART).
 *
 * Extraído 1:1 de `index.html` (Fase 1 del plan de deuda técnica). No cambia el
 * comportamiento actual — los "quirks" conocidos se preservan y se marcan con
 * `QUIRK:` para resolverlos más adelante con su propio test.
 *
 * Referencia de comandos: ver CONTEXTO_app_configurador.md §7.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Códigos de botón / conector
// ─────────────────────────────────────────────────────────────────────────────

/** Orden canónico de botones. El índice (0..7) es el que usa el firmware en `BTN:`. */
export const BTN_CODES = /** @type {const} */ (['BR', 'BA', 'BN', 'BC', 'FU', 'FD', 'FL', 'FR']);

/** @type {Record<string, number>} code → índice */
export const CODE_TO_IDX = { BR: 0, BA: 1, BN: 2, BC: 3, FU: 4, FD: 5, FL: 6, FR: 7 };

/** @type {Record<number, string>} índice → code */
export const IDX_TO_CODE = { 0: 'BR', 1: 'BA', 2: 'BN', 3: 'BC', 4: 'FU', 5: 'FD', 6: 'FL', 7: 'FR' };

// ─────────────────────────────────────────────────────────────────────────────
// Tabla de keycodes (firmware R009+) y su inversa (incluye tabla legacy)
// ─────────────────────────────────────────────────────────────────────────────

/** token de tecla especial → valor que espera el firmware (R009+). */
const KEY_TO_WIRE = {
  SPACE: ' ', ENTER: '215', TAB: '214', ESC: '216', BACKSPACE: '213', DELETE: '218',
  INSERT: '217', HOME: '221', END: '222', PAGE_UP: '219', PAGE_DOWN: '220',
  UP_ARROW: '209', DOWN_ARROW: '210', LEFT_ARROW: '211', RIGHT_ARROW: '212',
  F1: '193', F2: '194', F3: '195', F4: '196', F5: '197', F6: '198',
  F7: '199', F8: '200', F9: '201', F10: '202', F11: '203', F12: '204',
};

/**
 * Convierte un token (`'ENTER'`, `'F5'`, `'SPACE'`…) o un carácter suelto al valor
 * que viaja en el comando `CFG:`. Los caracteres y dígitos van en minúscula.
 * Equivalente a `cvKey()` de `index.html`.
 * @param {string} token
 * @returns {string}
 */
export function cvKey(token) {
  return KEY_TO_WIRE[token.toUpperCase()] ?? token.toLowerCase();
}

/**
 * Inversa de la tabla de keycodes: valor de wire (string) → token legible.
 * Incluye la tabla **legacy** (firmware anterior a R009) para poder leer
 * configuraciones viejas; en caso de colisión gana el código actual.
 * Equivalente a `REV_KEY` de `index.html`.
 * @type {Record<string, string>}
 */
export const REV_KEY = (() => {
  const fwd = {
    SPACE: ' ', ENTER: '215', TAB: '214', ESC: '216', BACKSPACE: '213', DELETE: '218',
    INSERT: '217', HOME: '221', END: '222', PAGE_UP: '219', PAGE_DOWN: '220',
    UP_ARROW: '209', DOWN_ARROW: '210', LEFT_ARROW: '211', RIGHT_ARROW: '212',
    F1: '193', F2: '194', F3: '195', F4: '196', F5: '197', F6: '198',
    F7: '199', F8: '200', F9: '201', F10: '202', F11: '203', F12: '204',
  };
  /** @type {Record<string, string>} */
  const rev = {};
  for (const [name, code] of Object.entries(fwd)) rev[String(code)] = name;
  rev['32'] = 'SPACE'; // ASCII espacio
  const legacy = {
    ENTER: '176', TAB: '179', ESC: '177', BACKSPACE: '178', DELETE: '212',
    INSERT: '209', HOME: '210', END: '213', PAGE_UP: '211', PAGE_DOWN: '214',
    UP_ARROW: '218', DOWN_ARROW: '217', LEFT_ARROW: '216', RIGHT_ARROW: '215',
    F1: '194', F2: '195', F3: '196', F4: '197', F5: '198', F6: '199',
    F7: '200', F8: '201', F9: '202', F10: '203', F11: '204', F12: '205',
  };
  for (const [name, code] of Object.entries(legacy)) {
    if (!rev[String(code)]) rev[String(code)] = name; // no pisar los actuales
  }
  return rev;
})();

// ─────────────────────────────────────────────────────────────────────────────
// Modificador principal según sistema operativo
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Letra del modificador principal: `'G'` (GUI/⌘) en Mac, `'C'` (Ctrl) en Windows.
 * @param {'mac'|'win'|string} osMode
 * @returns {'G'|'C'}
 */
export function primaryMod(osMode) {
  return osMode === 'mac' ? 'G' : 'C';
}

/**
 * Sustituye el placeholder `%P%` de los presets de fábrica por el modificador
 * principal. Equivale a lo que hace `applyPreset()` antes de enviar cada comando.
 * @param {string[]} cmds
 * @param {'mac'|'win'|string} osMode
 * @returns {string[]}
 */
export function resolvePreset(cmds, osMode) {
  const p = primaryMod(osMode);
  return cmds.map((c) => (c.includes('%P%') ? c.replace('%P%', p) : c));
}

// ─────────────────────────────────────────────────────────────────────────────
// Construcción de comandos
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} ButtonSpec
 * @property {string}  code        Código de botón: BR/BA/BN/BC/FU/FD/FL/FR.
 * @property {'K'|'M'|'X'} tipo    Teclado / Mouse / Desactivado.
 * @property {'P'|'R'|'O'|'T'} [modo='P']  Al presionar / al soltar / una vez / Tap-Hold (solo firmware -TH).
 *   'H' (holdeable) está retirado: el firmware nuevo responde ERR:MODE, así que nunca se envía (se degrada a 'P').
 * @property {number|string} [debounce=0] Milisegundos.
 * @property {'1'|'1D'|'1M'|'2'|'4'|'SU'|'SD'} [mouseAction='1'] Solo tipo 'M'.
 * @property {string}  [key='']    Solo tipo 'K'. Token o carácter; '' = solo modificadores.
 * @property {boolean} [ctrl]      Solo tipo 'K'.
 * @property {boolean} [shift]     Solo tipo 'K'.
 * @property {boolean} [alt]       Solo tipo 'K'.
 * @property {boolean} [gui]       Solo tipo 'K'.
 * @property {LongSpec} [largo]    Acción larga. Solo se usa con modo 'T'.
 * @property {number|string} [umbral] Umbral de pulsación larga en ms. Solo modo 'T'.
 *   Vacío / 0 = default del firmware (1000). Se acota a 100..5000.
 * @property {boolean} [tipoLargaPropio] El firmware (TH2+) acepta `TIPO_LARGA`: se envía como
 *   token final y la larga puede ser de otro tipo que la corta. Sin esto la larga hereda `tipo`.
 */

/**
 * Acción larga de Tap-Hold.
 * @typedef {Object} LongSpec
 * @property {'M'|'K'} [tipo]      Tipo de la larga. Solo cuenta si `tipoLargaPropio`; si no, es el de la corta.
 * @property {'1'|'2'|'4'|'SU'|'SD'} [mouseAction='1'] Solo larga de tipo mouse.
 * @property {boolean} [mantener]  Mantener clic (solo mouse, no con scroll).
 * @property {string}  [key='']    Solo larga de tipo teclado.
 * @property {boolean} [ctrl]
 * @property {boolean} [shift]
 * @property {boolean} [alt]
 * @property {boolean} [gui]
 */

/** Umbral por defecto del firmware (ms) y rango útil. */
export const TH_DEFAULT_MS = 1000;
export const TH_MIN_MS = 100;
export const TH_MAX_MS = 5000;

// ── Capacidades por generación de firmware ───────────────────────────────────
//
//   legacy  WHO sin sufijo (R013, R019…)  BTN de 7 campos   sin pulsación larga
//   TH1     WHO …-TH1                     BTN de 11 campos  corta/larga, la larga hereda el tipo
//   TH2+    WHO …-TH2 (o mayor)           BTN de 12 campos  corta/larga, tipo propio para la larga
//
// "Campos" = los que siguen al literal `BTN` (idx, tipo, modo, …).

/**
 * @typedef {Object} Caps
 * @property {'legacy'|'TH1'|'TH2'} gen  `'TH2'` vale también para TH3 en adelante.
 * @property {boolean} tapHold          Hay modo T (corta y larga).
 * @property {boolean} tipoLargaPropio  La acción larga puede ser de otro tipo (mouse/teclado) que la corta.
 */

/** @type {Caps} */
export const CAPS_LEGACY = Object.freeze({ gen: 'legacy', tapHold: false, tipoLargaPropio: false });
/** @type {Caps} */
export const CAPS_TH1 = Object.freeze({ gen: 'TH1', tapHold: true, tipoLargaPropio: false });
/** @type {Caps} */
export const CAPS_TH2 = Object.freeze({ gen: 'TH2', tapHold: true, tipoLargaPropio: true });

/**
 * Capacidades según la versión de `OK:WHO:<modelo>:<version>`. Sin sufijo `-TH<n>`, o con
 * una versión ilegible (WHO fallido), es legacy: el modo más conservador.
 * @param {string|null|undefined} version
 * @returns {Caps}
 */
export function capsFromVersion(version) {
  const m = /-TH(\d+)$/.exec(version || '');
  if (!m) return CAPS_LEGACY;
  return +m[1] >= 2 ? CAPS_TH2 : CAPS_TH1; // >=2: una TH3 no puede caer al modo viejo
}

/**
 * Capacidades según cuántos campos trae cada línea `BTN:` de GETALL (7 / 11 / 12 o más).
 * @param {number} n campos sin contar el literal `BTN`
 * @returns {Caps}
 */
export function capsFromFieldCount(n) {
  if (n >= 12) return CAPS_TH2;
  if (n >= 11) return CAPS_TH1;
  return CAPS_LEGACY;
}

/**
 * Cuántos campos trae una línea `BTN:` (sin contar el literal). 0 si no es una línea BTN.
 * @param {string} line
 * @returns {number}
 */
export function btnFieldCount(line) {
  return line.startsWith('BTN:') ? line.split(':').length - 1 : 0;
}

/**
 * Capacidades definitivas: el conteo de campos de GETALL manda sobre el nombre de la
 * versión (es lo que el firmware realmente habla). Sin líneas BTN leídas, queda la versión.
 * @param {string|null|undefined} version  de WHO
 * @param {number} fields  campos de las líneas BTN (0 = no se leyó ninguna)
 * @returns {{ caps: Caps, mismatch: boolean }}
 */
export function resolveCaps(version, fields) {
  const byVersion = capsFromVersion(version);
  if (!fields) return { caps: byVersion, mismatch: false };
  const byFields = capsFromFieldCount(fields);
  return { caps: byFields, mismatch: byFields.gen !== byVersion.gen };
}

/**
 * ¿La versión de firmware soporta Tap-Hold? (alias de `capsFromVersion(v).tapHold`)
 * @param {string|null|undefined} version
 * @returns {boolean}
 */
export function supportsTapHold(version) {
  return capsFromVersion(version).tapHold;
}

/**
 * Normaliza el umbral tipeado: vacío / inválido / 0 → 0 (default del firmware);
 * si no, se acota a 100..5000.
 * @param {number|string|undefined|null} v
 * @returns {number}
 */
export function normalizeThreshold(v) {
  const n = parseInt(String(v ?? '').trim(), 10);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(TH_MAX_MS, Math.max(TH_MIN_MS, n));
}

/**
 * Construye una línea `CFG:...` para un botón. Equivale a `applyBtn()` de
 * `index.html` pero sin leer el DOM.
 *
 *   `CFG:<code>:<tipo>:<modo>:<debounce>:<accion>:<mods>:<flags>`
 *   modo 'T' (solo firmware -TH) agrega 4 campos:
 *   `...:<accionLarga>:<modsLarga>:<flagsLarga>:<umbralMs>`
 *   y, solo en firmware TH2+ (`tipoLargaPropio`), un quinto: `:<M|K>` (tipo de la larga).
 *   Si no se manda `TIPO_LARGA`, el firmware hace que la larga herede el tipo de la corta.
 *
 * @param {ButtonSpec} spec
 * @returns {string}
 */
export function buildButtonCfg(spec) {
  const { code, tipo } = spec;
  /** @type {string} */
  let modo = spec.modo ?? 'P';
  if (modo === 'H') modo = 'P'; // retirado: el firmware nuevo responde ERR:MODE
  if (modo === 'T' && tipo === 'X') modo = 'P'; // un botón desactivado no tiene acción larga
  const debounce = spec.debounce ?? 0;

  let accion;
  let mods = '-';
  let flags = '-';

  if (tipo === 'X') {
    accion = '0';
  } else if (tipo === 'M') {
    const sel = spec.mouseAction || '1';
    if (sel === '1D') { accion = '1'; flags = 'D'; }
    else if (sel === '1M') { accion = '1'; flags = modo === 'T' ? '-' : 'M'; } // en Tap-Hold el tap es instantáneo
    else if (sel === 'SU') { accion = 'SU'; }
    else if (sel === 'SD') { accion = 'SD'; }
    else { accion = sel; }
  } else {
    // tipo 'K'
    const raw = (spec.key || '').trim();
    accion = raw ? cvKey(raw) : '0';
    mods = (spec.ctrl ? 'C' : '') + (spec.shift ? 'S' : '') + (spec.alt ? 'A' : '') + (spec.gui ? 'G' : '') || '-';
  }

  const base = `CFG:${code}:${tipo}:${modo}:${debounce}:${accion}:${mods}:${flags}`;
  if (modo !== 'T') return base;

  const lg = spec.largo || {};
  // Tipo de la larga: propio solo en TH2+; antes, es el de la corta.
  /** @type {'M'|'K'} */
  const tipoL = spec.tipoLargaPropio && lg.tipo ? lg.tipo : tipo === 'M' ? 'M' : 'K';
  let accionL;
  let modsL = '0';
  let flagsL = '0';
  if (tipoL === 'M') {
    accionL = lg.mouseAction || '1';
    if (lg.mantener && accionL !== 'SU' && accionL !== 'SD') flagsL = 'M';
  } else {
    const raw = (lg.key || '').trim();
    accionL = raw ? cvKey(raw) : '0';
    modsL = (lg.ctrl ? 'C' : '') + (lg.shift ? 'S' : '') + (lg.alt ? 'A' : '') + (lg.gui ? 'G' : '') || '0';
  }
  const out = `${base}:${accionL}:${modsL}:${flagsL}:${normalizeThreshold(spec.umbral)}`;
  return spec.tipoLargaPropio ? `${out}:${tipoL}` : out;
}

/**
 * @typedef {Object} ArrowSpec
 * @property {number|string} fmode   0 individual · 1 cursor · 2 teclas ↑↓←→.
 * @property {number|string} [orient] 0..3.
 * @property {number|string} [vel]    1..50 (solo fmode 0/1).
 * @property {boolean}       [acel]   (solo fmode 0/1).
 */

/**
 * Construye la secuencia de comandos de la sección "flechas" / "conectores
 * centrales". Equivale a `applyArrows()` / `applyDishubCenter()`.
 * @param {ArrowSpec} spec
 * @returns {string[]}
 */
export function buildArrowCommands(spec) {
  const m = parseInt(String(spec.fmode), 10);
  const cmds = [`FMODE:${m}`, `ORIENT:${spec.orient}`];
  if (m === 0 || m === 1) {
    cmds.push(`VEL:${spec.vel}`);
    cmds.push(`ACEL:${spec.acel ? '1' : '0'}`);
  }
  return cmds;
}

/**
 * Convierte una config (leída del dispositivo, o guardada como preset — donde
 * los campos globales pueden faltar) en la secuencia de comandos para
 * reaplicarla. Equivale al cuerpo de `applyCustom()`.
 *
 * QUIRK: cuando no hay modificadores ni flags el separador queda como `'- '`
 * (con espacio final), distinto de `buildButtonCfg` que usa `'-'`. Se preserva
 * el comportamiento actual; ver `tests/protocol.test.js` → "QUIRK".
 *
 * @param {StoredCfg} cfg
 * @param {{ tapHold?: boolean }} [opts] `tapHold`: el firmware conectado soporta modo 'T'.
 * @returns {string[]}
 */
export function cfgToCommands(cfg, opts = {}) {
  const TL = { 0: 'M', 1: 'K', 2: 'X' };
  // 2 (holdeable heredado) se degrada a 'P', igual que el firmware nuevo. 4 (Tap-Hold)
  // solo se emite si el firmware lo soporta; si no, queda como 'P' con la acción corta.
  const ML = { 0: 'P', 1: 'R', 2: 'P', 3: 'O', 4: opts.tapHold ? 'T' : 'P' };
  /** @type {string[]} */
  const cmds = [];

  /** Acción como viaja en `CFG:` (mouse: SU/SD/dígito; teclado: carácter o código). */
  const wireAction = (/** @type {number} */ tipo, /** @type {number} */ accion) => {
    if (accion === 8) return 'SU';
    if (accion === 16) return 'SD';
    if (tipo === 1 && accion > 0 && accion < 128) return String.fromCharCode(accion);
    return String(accion);
  };

  for (const [idx, c] of Object.entries(cfg.btns || {})) {
    const code = IDX_TO_CODE[parseInt(idx, 10)];
    if (!code) continue;

    const ac = wireAction(c.tipo, c.accion);

    const mm = [];
    if (c.mods & 0x01) mm.push('C');
    if (c.mods & 0x02) mm.push('S');
    if (c.mods & 0x04) mm.push('A');
    if (c.mods & 0x08) mm.push('G');

    const fl = [];
    if (c.flags & 0x01) fl.push('D');
    if (c.flags & 0x02) fl.push('M');

    const modo = ML[c.modo] || 'P';
    let line =
      `CFG:${code}:${TL[c.tipo] || 'X'}:${modo}:${c.debounce}:${ac}:` +
      `${mm.join('') || '- '}:${fl.join('') || '- '}`; // QUIRK: '- ' con espacio
    if (modo === 'T') {
      const ml = [];
      const modsL = c.modsLarga || 0;
      if (modsL & 0x01) ml.push('C');
      if (modsL & 0x02) ml.push('S');
      if (modsL & 0x04) ml.push('A');
      if (modsL & 0x08) ml.push('G');
      const flagsL = (c.flagsLarga || 0) & 0x02 ? 'M' : '0';
      line += `:${wireAction(c.tipo, c.accionLarga || 0)}:${ml.join('') || '0'}:${flagsL}:${c.umbral || 0}`;
    }
    cmds.push(line);
  }

  if (cfg.fmode != null) cmds.push(`FMODE:${cfg.fmode}`);
  if (cfg.orient != null) cmds.push(`ORIENT:${cfg.orient}`);
  if (cfg.vel != null) cmds.push(`VEL:${cfg.vel}`);
  if (cfg.acel != null) cmds.push(`ACEL:${cfg.acel}`);

  return cmds;
}

// ─────────────────────────────────────────────────────────────────────────────
// Parseo de las respuestas del dispositivo
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} ButtonCfg
 * @property {number} tipo      0 mouse · 1 teclado · 2 desactivado.
 * @property {number} modo      0 press · 1 release · 3 once · 4 Tap-Hold. (2 = holdeable, retirado: el parser lo degrada a 0.)
 * @property {number} debounce  ms.
 * @property {number} accion    keycode / char code / acción de mouse.
 * @property {number} mods      bitmask: 1 Ctrl · 2 Shift · 4 Alt · 8 GUI.
 * @property {number} flags     bitmask: 1 doble · 2 toggle/mantener.
 * @property {number} [accionLarga] Solo firmware -TH (línea BTN de 11 campos o más).
 * @property {number} [modsLarga]   Idem.
 * @property {number} [flagsLarga]  Idem: 2 = mantener clic.
 * @property {number} [umbral]      Idem: ms; 0 = default (1000).
 * @property {number} [tipoLarga]   Tipo de la acción larga: 0 mouse · 1 teclado. Siempre presente;
 *   si el firmware no lo informa (legacy, TH1) es igual a `tipo`.
 */

/**
 * Config completa, tal como la produce `emptyCfg()` / `parseDeviceLine()`.
 * @typedef {Object} DeviceCfg
 * @property {number|null} orient
 * @property {number|null} vel
 * @property {number|null} acel
 * @property {number|null} fmode
 * @property {Record<string, ButtonCfg>} btns  clave = índice de botón "0".."7".
 */

/**
 * Config posiblemente parcial (un preset guardado puede no tener los campos
 * globales). Es lo que consume `cfgToCommands()`. Un `DeviceCfg` es un
 * `StoredCfg` válido.
 * @typedef {Object} StoredCfg
 * @property {Record<string, ButtonCfg>} btns
 * @property {number|null} [fmode]
 * @property {number|null} [orient]
 * @property {number|null} [vel]
 * @property {number|null} [acel]
 */

/**
 * Config vacía. Equivale a `mkCfg()` de `index.html`.
 * @returns {DeviceCfg}
 */
export function emptyCfg() {
  return { orient: null, vel: null, acel: null, fmode: null, btns: {} };
}

/**
 * Si la línea es una respuesta `OK:WHO:<modelo>:<version>`, devuelve
 * `{ model, version }`. Si no, `null`.
 * @param {string} line
 * @returns {{ model: string, version: string } | null}
 */
export function parseWho(line) {
  if (!line.startsWith('OK:WHO:')) return null;
  const p = line.split(':'); // ['OK','WHO','disMouse','R019']
  return { model: p[2], version: p[3] };
}

/**
 * Vuelca una línea de respuesta de `GETALL` (`ORIENT:`, `VEL:`, `ACEL:`,
 * `FMODE:`, `BTN:`) dentro de `cfg`, mutándolo. Ignora `OK:WHO:` (eso lo maneja
 * `parseWho`) y cualquier línea desconocida. Equivale a `parseLine()` de
 * `index.html` sin el efecto colateral sobre la promesa de WHO.
 *
 * Las líneas `BTN:` se leen por posición y toleran cualquier cantidad de campos:
 * 7 (legacy), 11 (TH1: + acción larga y umbral), 12 (TH2: + tipo de la larga) o más
 * (se ignoran los sobrantes). Lo que falta se rellena con 0 y `tipoLarga = tipo`.
 * @param {string} line
 * @param {DeviceCfg} cfg
 * @returns {DeviceCfg} el mismo `cfg`, por conveniencia.
 */
export function parseDeviceLine(line, cfg) {
  if (line.startsWith('OK:WHO:')) {
    // no-op acá — ver parseWho()
  } else if (line.startsWith('ORIENT:')) {
    cfg.orient = parseInt(line.slice(7), 10);
  } else if (line.startsWith('VEL:')) {
    cfg.vel = parseInt(line.slice(4), 10);
  } else if (line.startsWith('ACEL:')) {
    cfg.acel = parseInt(line.slice(5), 10);
  } else if (line.startsWith('FMODE:')) {
    cfg.fmode = parseInt(line.slice(6), 10);
  } else if (line.startsWith('BTN:')) {
    const p = line.split(':');
    if (p.length < 8) return cfg; // BTN incompleta: no hay de dónde sacar los 7 campos base
    const n = (/** @type {number} */ i) => (p[i] === undefined || p[i] === '' ? 0 : +p[i]);
    const tipo = +p[2];
    /** @type {ButtonCfg} */
    const b = {
      tipo, modo: +p[3] === 2 ? 0 : +p[3], // 2 (holdeable heredado) → "Al presionar"
      debounce: +p[4], accion: +p[5], mods: +p[6], flags: +p[7],
      accionLarga: n(8), modsLarga: n(9), flagsLarga: n(10), umbral: n(11),
      tipoLarga: p.length > 12 && p[12] !== '' ? +p[12] : tipo,
    };
    cfg.btns[p[1]] = b;
  }
  return cfg;
}

/**
 * ¿Es una línea `BTN:` de 11 campos o más (firmware con Tap-Hold)?
 * Los "7 campos" del formato viejo no cuentan el literal `BTN`.
 * @param {string} line
 * @returns {boolean}
 */
export function isExtendedBtnLine(line) {
  return btnFieldCount(line) >= 11;
}

/**
 * Mensaje legible para los errores del firmware ligados a modo de disparo /
 * Tap-Hold. `null` para cualquier otra línea (no se toca su manejo actual).
 * @param {string} line
 * @returns {string | null}
 */
export function describeDeviceError(line) {
  const m = /^ERR:(MODE|ACTIONLARGA|MODSLARGA|FLAGSLARGA|THRESHOLD|TYPELARGA)\b/.exec(line);
  if (!m) return null;
  /** @type {Record<string, string>} */
  const msgs = {
    MODE: 'El dispositivo no acepta ese modo de disparo.',
    ACTIONLARGA: 'Acción larga inválida: revisá la tecla o acción elegida para la pulsación larga.',
    MODSLARGA: 'Modificadores inválidos en la acción larga.',
    FLAGSLARGA: 'Opción inválida en la acción larga (mantener clic solo aplica al mouse).',
    THRESHOLD: 'Falta o es inválido el umbral de pulsación larga.',
    TYPELARGA: 'Tipo inválido para la acción larga (tiene que ser mouse o teclado).',
  };
  return msgs[m[1]];
}
