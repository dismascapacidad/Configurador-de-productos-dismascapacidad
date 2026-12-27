// @ts-check
/**
 * Spec de la capa de protocolo (`src/protocol.js`).
 *
 * Objetivo de Fase 1: fijar el comportamiento ACTUAL antes de modularizar el
 * resto de la app. Los casos se derivan de los presets de fábrica (`FACTORY_CMDS`
 * en `index.html`) y de las respuestas típicas de `GETALL` / `WHO`.
 *
 * Corre hoy en el navegador (`tests/index.html`) y, cuando haya Node, tal cual
 * bajo Vitest (`test` + `expect` como globales).
 */

import * as P from '../src/protocol.js';

// `test` y `expect` son globales: los provee Vitest (globals:true) o, en el
// runner de navegador, tests/harness.js vía tests/index.html.

// ── Keycodes ────────────────────────────────────────────────────────────────

test('cvKey: caracteres y dígitos van a minúscula', () => {
  expect(P.cvKey('a')).toBe('a');
  expect(P.cvKey('A')).toBe('a');
  expect(P.cvKey('W')).toBe('w');
  expect(P.cvKey('1')).toBe('1');
});

test('cvKey: tokens especiales → valor de wire (firmware R009+)', () => {
  expect(P.cvKey('ENTER')).toBe('215');
  expect(P.cvKey('UP_ARROW')).toBe('209');
  expect(P.cvKey('F5')).toBe('197');
  expect(P.cvKey('SPACE')).toBe(' ');
});

test('REV_KEY: es la inversa de la tabla actual', () => {
  expect(P.REV_KEY['215']).toBe('ENTER');
  expect(P.REV_KEY['209']).toBe('UP_ARROW');
  expect(P.REV_KEY['204']).toBe('F12');
  expect(P.REV_KEY['32']).toBe('SPACE');
});

test('REV_KEY: la tabla legacy no pisa a la actual', () => {
  expect(P.REV_KEY['176']).toBe('ENTER');       // solo legacy
  expect(P.REV_KEY['212']).toBe('RIGHT_ARROW'); // colisión legacy(DELETE)/actual(RIGHT_ARROW) → gana actual
});

// ── buildButtonCfg ─────────────────────────────────────────────────────────

test('buildButtonCfg: acciones de mouse', () => {
  expect(P.buildButtonCfg({ code: 'BR', tipo: 'M', mouseAction: '1' })).toBe('CFG:BR:M:P:0:1:-:-');
  expect(P.buildButtonCfg({ code: 'BN', tipo: 'M', mouseAction: '1D' })).toBe('CFG:BN:M:P:0:1:-:D');
  expect(P.buildButtonCfg({ code: 'BC', tipo: 'M', mouseAction: '1M' })).toBe('CFG:BC:M:P:0:1:-:M');
  expect(P.buildButtonCfg({ code: 'BN', tipo: 'M', mouseAction: 'SU' })).toBe('CFG:BN:M:P:0:SU:-:-');
  expect(P.buildButtonCfg({ code: 'BA', tipo: 'M', mouseAction: '2' })).toBe('CFG:BA:M:P:0:2:-:-');
});

test('buildButtonCfg: teclado con y sin modificadores', () => {
  expect(P.buildButtonCfg({ code: 'BR', tipo: 'K', key: 's' })).toBe('CFG:BR:K:P:0:s:-:-');
  expect(P.buildButtonCfg({ code: 'BC', tipo: 'K', key: 'ENTER' })).toBe('CFG:BC:K:P:0:215:-:-');
  expect(P.buildButtonCfg({ code: 'BN', tipo: 'K', key: 'c', ctrl: true })).toBe('CFG:BN:K:P:0:c:C:-');
  expect(P.buildButtonCfg({ code: 'BN', tipo: 'K', key: '', ctrl: true, shift: true })).toBe('CFG:BN:K:P:0:0:CS:-');
});

test('buildButtonCfg: desactivado y modo/debounce personalizados', () => {
  expect(P.buildButtonCfg({ code: 'FU', tipo: 'X' })).toBe('CFG:FU:X:P:0:0:-:-');
  expect(P.buildButtonCfg({ code: 'BR', tipo: 'M', mouseAction: '1', modo: 'R', debounce: 150 }))
    .toBe('CFG:BR:M:R:150:1:-:-');
});

test('buildButtonCfg: reproduce las líneas CFG del preset asterics_barrido', () => {
  const specs = /** @type {const} */ ([
    { code: 'BR', tipo: 'K', key: 's' }, { code: 'BN', tipo: 'K', key: 's' },
    { code: 'BA', tipo: 'K', key: 'c' }, { code: 'BC', tipo: 'K', key: 'c' },
    { code: 'FU', tipo: 'X' }, { code: 'FD', tipo: 'X' }, { code: 'FL', tipo: 'X' }, { code: 'FR', tipo: 'X' },
  ]);
  expect(specs.map((s) => P.buildButtonCfg(s))).toEqual([
    'CFG:BR:K:P:0:s:-:-', 'CFG:BN:K:P:0:s:-:-',
    'CFG:BA:K:P:0:c:-:-', 'CFG:BC:K:P:0:c:-:-',
    'CFG:FU:X:P:0:0:-:-', 'CFG:FD:X:P:0:0:-:-', 'CFG:FL:X:P:0:0:-:-', 'CFG:FR:X:P:0:0:-:-',
  ]);
});

// ── buildArrowCommands ─────────────────────────────────────────────────────

test('buildArrowCommands: modo cursor emite VEL y ACEL', () => {
  expect(P.buildArrowCommands({ fmode: 1, orient: 0, vel: 35, acel: true }))
    .toEqual(['FMODE:1', 'ORIENT:0', 'VEL:35', 'ACEL:1']);
});

test('buildArrowCommands: modo teclas ↑↓←→ no emite VEL/ACEL', () => {
  expect(P.buildArrowCommands({ fmode: 2, orient: 3 }))
    .toEqual(['FMODE:2', 'ORIENT:3']);
});

test('buildArrowCommands: modo individual sí emite VEL/ACEL', () => {
  expect(P.buildArrowCommands({ fmode: 0, orient: 0, vel: 25, acel: false }))
    .toEqual(['FMODE:0', 'ORIENT:0', 'VEL:25', 'ACEL:0']);
});

test('buildButtonCfg + buildArrowCommands reproducen el preset std_enter completo', () => {
  const cmds = [
    P.buildButtonCfg({ code: 'BR', tipo: 'M', mouseAction: '1' }),
    P.buildButtonCfg({ code: 'BN', tipo: 'M', mouseAction: '1D' }),
    P.buildButtonCfg({ code: 'BC', tipo: 'K', key: 'ENTER' }),
    P.buildButtonCfg({ code: 'BA', tipo: 'M', mouseAction: '2' }),
    ...P.buildArrowCommands({ fmode: 1, orient: 0, vel: 35, acel: true }),
  ];
  expect(cmds).toEqual([
    'CFG:BR:M:P:0:1:-:-', 'CFG:BN:M:P:0:1:-:D',
    'CFG:BC:K:P:0:215:-:-', 'CFG:BA:M:P:0:2:-:-',
    'FMODE:1', 'ORIENT:0', 'VEL:35', 'ACEL:1',
  ]);
});

// ── resolvePreset / primaryMod ─────────────────────────────────────────────

test('primaryMod: Mac → G, Windows → C', () => {
  expect(P.primaryMod('mac')).toBe('G');
  expect(P.primaryMod('win')).toBe('C');
});

test('resolvePreset: sustituye %P% según osMode (preset std_copy)', () => {
  const raw = ['CFG:BR:M:P:0:1:-:-', 'CFG:BN:K:P:0:c:%P%:-', 'CFG:BC:K:P:0:v:%P%:-', 'FMODE:1'];
  expect(P.resolvePreset(raw, 'win')).toEqual([
    'CFG:BR:M:P:0:1:-:-', 'CFG:BN:K:P:0:c:C:-', 'CFG:BC:K:P:0:v:C:-', 'FMODE:1',
  ]);
  expect(P.resolvePreset(raw, 'mac')).toEqual([
    'CFG:BR:M:P:0:1:-:-', 'CFG:BN:K:P:0:c:G:-', 'CFG:BC:K:P:0:v:G:-', 'FMODE:1',
  ]);
});

// ── parseWho ───────────────────────────────────────────────────────────────

test('parseWho: reconoce OK:WHO y extrae modelo/versión', () => {
  expect(P.parseWho('OK:WHO:disMouse:R019')).toEqual({ model: 'disMouse', version: 'R019' });
  expect(P.parseWho('OK:WHO:disHub:R013')).toEqual({ model: 'disHub', version: 'R013' });
  expect(P.parseWho('OK:WHO:AdMouse:R019')).toEqual({ model: 'AdMouse', version: 'R019' });
});

test('parseWho: null para cualquier otra línea', () => {
  expect(P.parseWho('FMODE:1')).toBeNull();
  expect(P.parseWho('OK:SAVED')).toBeNull();
});

// ── parseDeviceLine ────────────────────────────────────────────────────────

/** Lo que el parser rellena cuando la línea BTN no trae acción larga (legacy). */
const NO_LONG = { accionLarga: 0, modsLarga: 0, flagsLarga: 0, umbral: 0 };

test('parseDeviceLine: vuelca ORIENT/VEL/ACEL/FMODE/BTN en el cfg', () => {
  const cfg = P.emptyCfg();
  ['FMODE:1', 'ORIENT:2', 'VEL:35', 'ACEL:1',
    'BTN:0:0:0:0:1:0:0', 'BTN:2:1:0:50:99:1:0'].forEach((l) => P.parseDeviceLine(l, cfg));
  expect(cfg).toEqual({
    orient: 2, vel: 35, acel: 1, fmode: 1,
    btns: {
      0: { tipo: 0, modo: 0, debounce: 0, accion: 1, mods: 0, flags: 0, ...NO_LONG, tipoLarga: 0 },
      2: { tipo: 1, modo: 0, debounce: 50, accion: 99, mods: 1, flags: 0, ...NO_LONG, tipoLarga: 1 },
    },
  });
});

test('parseDeviceLine: ignora OK:WHO y líneas desconocidas', () => {
  const cfg = P.emptyCfg();
  P.parseDeviceLine('OK:WHO:disMouse:R019', cfg);
  P.parseDeviceLine('ruido cualquiera', cfg);
  expect(cfg).toEqual(P.emptyCfg());
});

// ── cfgToCommands (round-trip) ─────────────────────────────────────────────

test('cfgToCommands: round-trip de un cfg leído del dispositivo — QUIRK del separador "- "', () => {
  const cfg = {
    orient: 0, vel: 35, acel: 1, fmode: 1,
    btns: {
      0: { tipo: 0, modo: 0, debounce: 0, accion: 1, mods: 0, flags: 0 },  // BR: clic izquierdo
      2: { tipo: 1, modo: 0, debounce: 0, accion: 99, mods: 1, flags: 0 }, // BN: 'c' + Ctrl
    },
  };
  // QUIRK: el fallback sin mods/flags es '- ' (con espacio), no '-'. Es el
  // comportamiento actual de applyCustom(); se documenta, no se "corrige" acá.
  expect(P.cfgToCommands(cfg)).toEqual([
    'CFG:BR:M:P:0:1:- :- ',
    'CFG:BN:K:P:0:c:C:- ',
    'FMODE:1', 'ORIENT:0', 'VEL:35', 'ACEL:1',
  ]);
});

test('cfgToCommands: scroll (8/16) y flags doble/mantener', () => {
  const cfg = {
    btns: {
      0: { tipo: 0, modo: 0, debounce: 0, accion: 8, mods: 0, flags: 0 },  // scroll ↑
      1: { tipo: 0, modo: 0, debounce: 0, accion: 1, mods: 0, flags: 1 },  // doble clic
      2: { tipo: 0, modo: 0, debounce: 0, accion: 1, mods: 0, flags: 2 },  // mantener
    },
  };
  expect(P.cfgToCommands(cfg)).toEqual([
    'CFG:BR:M:P:0:SU:- :- ',
    'CFG:BA:M:P:0:1:- :D',
    'CFG:BN:M:P:0:1:- :M',
  ]);
});

// ── Tap-Hold (firmware -TH) ────────────────────────────────────────────────

test('supportsTapHold: solo versiones con sufijo -TH<n>', () => {
  expect(P.supportsTapHold('R013-TH1')).toBe(true);
  expect(P.supportsTapHold('R019-TH12')).toBe(true);
  expect(P.supportsTapHold('R013')).toBe(false);
  expect(P.supportsTapHold('R018')).toBe(false);
  expect(P.supportsTapHold('')).toBe(false);
  expect(P.supportsTapHold(undefined)).toBe(false);
});

test('buildButtonCfg: modo T agrega los 4 campos (ejemplos del protocolo)', () => {
  expect(P.buildButtonCfg({
    code: 'BR', tipo: 'M', modo: 'T', mouseAction: '1',
    largo: { mouseAction: '1', mantener: true }, umbral: 400,
  })).toBe('CFG:BR:M:T:0:1:-:-:1:0:M:400');
  expect(P.buildButtonCfg({
    code: 'BC', tipo: 'K', modo: 'T', key: 'ENTER',
    largo: { key: 'ESC' }, umbral: 600,
  })).toBe('CFG:BC:K:T:0:215:-:-:216:0:0:600');
});

test('buildButtonCfg: T con mods largos, scroll y umbral vacío/fuera de rango', () => {
  expect(P.buildButtonCfg({
    code: 'BN', tipo: 'K', modo: 'T', key: 'a', largo: { key: 'c', ctrl: true, shift: true },
  })).toBe('CFG:BN:K:T:0:a:-:-:c:CS:0:0');
  expect(P.buildButtonCfg({
    code: 'BN', tipo: 'M', modo: 'T', mouseAction: '1', largo: { mouseAction: 'SU', mantener: true }, umbral: 9999,
  })).toBe('CFG:BN:M:T:0:1:-:-:SU:0:0:5000');
  expect(P.normalizeThreshold('')).toBe(0);
  expect(P.normalizeThreshold(50)).toBe(100);
});

test('buildButtonCfg: en T el "mantener clic" de la acción corta se ignora; doble sí aplica', () => {
  expect(P.buildButtonCfg({ code: 'BR', tipo: 'M', modo: 'T', mouseAction: '1M', largo: { mouseAction: '2' }, umbral: 0 }))
    .toBe('CFG:BR:M:T:0:1:-:-:2:0:0:0');
  expect(P.buildButtonCfg({ code: 'BR', tipo: 'M', modo: 'T', mouseAction: '1D', largo: { mouseAction: '2' }, umbral: 0 }))
    .toBe('CFG:BR:M:T:0:1:-:D:2:0:0:0');
});

test('buildButtonCfg: P/R/O siguen en 7 campos; H nunca se envía', () => {
  for (const modo of /** @type {const} */ (['P', 'R', 'O'])) {
    const n = P.buildButtonCfg({ code: 'BR', tipo: 'M', modo, mouseAction: '1', largo: { key: 'x' }, umbral: 500 }).split(':').length;
    expect(n).toBe(8); // CFG + 7 campos
  }
  expect(P.buildButtonCfg({ code: 'BR', tipo: 'M', modo: /** @type {any} */ ('H'), mouseAction: '1' }))
    .toBe('CFG:BR:M:P:0:1:-:-');
});

test('parseDeviceLine: BTN de 11 campos (Tap-Hold) y de 7 conviven', () => {
  const cfg = P.emptyCfg();
  P.parseDeviceLine('BTN:0:0:4:0:1:0:0:1:0:2:400', cfg);
  P.parseDeviceLine('BTN:1:0:0:0:1:0:0', cfg);
  expect(cfg.btns[0]).toEqual({
    tipo: 0, modo: 4, debounce: 0, accion: 1, mods: 0, flags: 0,
    accionLarga: 1, modsLarga: 0, flagsLarga: 2, umbral: 400,
    tipoLarga: 0, // TH1 no informa el tipo de la larga: es el de la corta
  });
  expect(cfg.btns[1]).toEqual({ tipo: 0, modo: 0, debounce: 0, accion: 1, mods: 0, flags: 0, ...NO_LONG, tipoLarga: 0 });
});

test('parseDeviceLine: BTN de 12 campos (TH2) trae el tipo propio de la larga', () => {
  const cfg = P.emptyCfg();
  P.parseDeviceLine('BTN:0:0:4:0:1:0:0:215:0:0:600:1', cfg); // corta mouse, larga teclado Enter
  P.parseDeviceLine('BTN:3:1:4:0:215:0:0:1:0:2:600:0', cfg); // corta teclado, larga mouse
  expect(cfg.btns[0].tipo).toBe(0);
  expect(cfg.btns[0].tipoLarga).toBe(1);
  expect(cfg.btns[0].accionLarga).toBe(215);
  expect(cfg.btns[3].tipoLarga).toBe(0);
  expect(cfg.btns[3].flagsLarga).toBe(2);
});

test('parseDeviceLine: tolera campos de más (TH3+) y descarta BTN incompletas', () => {
  const cfg = P.emptyCfg();
  P.parseDeviceLine('BTN:0:0:4:0:1:0:0:215:0:0:600:1:99:42', cfg);
  expect(cfg.btns[0].tipoLarga).toBe(1);
  expect(cfg.btns[0].umbral).toBe(600);
  P.parseDeviceLine('BTN:1:0:0', cfg);
  expect(cfg.btns[1]).toBeUndefined();
});

test('parseDeviceLine: modo 2 (holdeable heredado) se degrada a 0', () => {
  const cfg = P.emptyCfg();
  P.parseDeviceLine('BTN:0:0:2:0:1:0:0', cfg);
  P.parseDeviceLine('BTN:1:0:2:0:1:0:0:0:0:0:0', cfg);
  expect(cfg.btns[0].modo).toBe(0);
  expect(cfg.btns[1].modo).toBe(0);
});

test('cfgToCommands: round-trip de un botón T y degradación sin soporte', () => {
  const cfg = {
    btns: {
      3: { tipo: 1, modo: 4, debounce: 0, accion: 215, mods: 0, flags: 0, accionLarga: 216, modsLarga: 1, flagsLarga: 0, umbral: 600 },
      0: { tipo: 0, modo: 4, debounce: 0, accion: 1, mods: 0, flags: 0, accionLarga: 1, modsLarga: 0, flagsLarga: 2, umbral: 0 },
    },
  };
  expect(P.cfgToCommands(cfg, { tapHold: true })).toEqual([
    'CFG:BR:M:T:0:1:- :- :1:0:M:0',
    'CFG:BC:K:T:0:215:- :- :216:C:0:600',
  ]);
  expect(P.cfgToCommands(cfg)).toEqual(['CFG:BR:M:P:0:1:- :- ', 'CFG:BC:K:P:0:215:- :- ']);
});

test('cfgToCommands: modo 3 → O, modo 2 → P (nunca H)', () => {
  const cfg = { btns: { 0: { tipo: 0, modo: 3, debounce: 0, accion: 1, mods: 0, flags: 0 }, 1: { tipo: 0, modo: 2, debounce: 0, accion: 1, mods: 0, flags: 0 } } };
  expect(P.cfgToCommands(cfg)).toEqual(['CFG:BR:M:O:0:1:- :- ', 'CFG:BA:M:P:0:1:- :- ']);
});

test('describeDeviceError: errores de Tap-Hold legibles; el resto null', () => {
  for (const e of ['MODE', 'ACTIONLARGA', 'MODSLARGA', 'FLAGSLARGA', 'THRESHOLD']) {
    expect(typeof P.describeDeviceError('ERR:' + e)).toBe('string');
  }
  expect(P.describeDeviceError('ERR:FOO')).toBeNull();
  expect(P.describeDeviceError('OK:CFG')).toBeNull();
});

// ── Generaciones de firmware (legacy / TH1 / TH2) ──────────────────────────

test('capsFromVersion: legacy sin sufijo, TH1, TH2 y TH3 en adelante', () => {
  expect(P.capsFromVersion('R013')).toBe(P.CAPS_LEGACY);
  expect(P.capsFromVersion('R019')).toBe(P.CAPS_LEGACY);
  expect(P.capsFromVersion('R013-TH1')).toBe(P.CAPS_TH1);
  expect(P.capsFromVersion('R019-TH2')).toBe(P.CAPS_TH2);
  expect(P.capsFromVersion('R019-TH3')).toBe(P.CAPS_TH2); // >=2: una futura TH3 no cae al modo viejo
  expect(P.capsFromVersion('R019-TH12')).toBe(P.CAPS_TH2);
});

test('capsFromVersion: WHO fallido o ilegible → legacy (lo más conservador)', () => {
  for (const v of [undefined, null, '', 'basura', 'R013-TH', 'R013-THx', 'TH2-R013']) {
    expect(P.capsFromVersion(v)).toBe(P.CAPS_LEGACY);
  }
});

test('capacidades de cada generación', () => {
  expect(P.CAPS_LEGACY).toEqual({ gen: 'legacy', tapHold: false, tipoLargaPropio: false });
  expect(P.CAPS_TH1).toEqual({ gen: 'TH1', tapHold: true, tipoLargaPropio: false });
  expect(P.CAPS_TH2).toEqual({ gen: 'TH2', tapHold: true, tipoLargaPropio: true });
});

test('btnFieldCount y capsFromFieldCount: 7 legacy · 11 TH1 · 12+ TH2', () => {
  expect(P.btnFieldCount('BTN:0:0:0:0:1:0:0')).toBe(7);
  expect(P.btnFieldCount('BTN:0:0:4:0:1:0:0:1:0:2:400')).toBe(11);
  expect(P.btnFieldCount('BTN:0:0:4:0:1:0:0:1:0:2:400:0')).toBe(12);
  expect(P.btnFieldCount('FMODE:1')).toBe(0);
  expect(P.capsFromFieldCount(7)).toBe(P.CAPS_LEGACY);
  expect(P.capsFromFieldCount(11)).toBe(P.CAPS_TH1);
  expect(P.capsFromFieldCount(12)).toBe(P.CAPS_TH2);
  expect(P.capsFromFieldCount(14)).toBe(P.CAPS_TH2);
});

test('resolveCaps: el conteo de campos manda sobre la versión, y avisa si no coinciden', () => {
  expect(P.resolveCaps('R013-TH1', 11)).toEqual({ caps: P.CAPS_TH1, mismatch: false });
  expect(P.resolveCaps('R019-TH2', 12)).toEqual({ caps: P.CAPS_TH2, mismatch: false });
  expect(P.resolveCaps('R013', 7)).toEqual({ caps: P.CAPS_LEGACY, mismatch: false });
  // El WHO dice TH2 pero el firmware habla TH1: manda el formato.
  expect(P.resolveCaps('R019-TH2', 11)).toEqual({ caps: P.CAPS_TH1, mismatch: true });
  // El WHO no dice nada (o dice legacy) pero hay 12 campos: es TH2.
  expect(P.resolveCaps('R019', 12)).toEqual({ caps: P.CAPS_TH2, mismatch: true });
  expect(P.resolveCaps('R013-TH1', 7)).toEqual({ caps: P.CAPS_LEGACY, mismatch: true });
  // Sin líneas BTN leídas queda lo que dijo el WHO.
  expect(P.resolveCaps('R019-TH2', 0)).toEqual({ caps: P.CAPS_TH2, mismatch: false });
  expect(P.resolveCaps(undefined, 0)).toEqual({ caps: P.CAPS_LEGACY, mismatch: false });
});

test('buildButtonCfg TH2: token final M/K con la larga de tipo propio (ejemplos del protocolo)', () => {
  const th2 = /** @type {const} */ ({ tipoLargaPropio: true });
  expect(P.buildButtonCfg({
    code: 'BR', tipo: 'M', modo: 'T', mouseAction: '1', ...th2,
    largo: { tipo: 'K', key: 'ENTER' }, umbral: 600,
  })).toBe('CFG:BR:M:T:0:1:-:-:215:0:0:600:K');
  expect(P.buildButtonCfg({
    code: 'BC', tipo: 'K', modo: 'T', key: 'ENTER', ...th2,
    largo: { tipo: 'M', mouseAction: '1' }, umbral: 600,
  })).toBe('CFG:BC:K:T:0:215:-:-:1:0:0:600:M');
  expect(P.buildButtonCfg({
    code: 'BN', tipo: 'K', modo: 'T', key: 'a', ...th2,
    largo: { tipo: 'M', mouseAction: 'SU', mantener: true }, umbral: 500,
  })).toBe('CFG:BN:K:T:0:a:-:-:SU:0:0:500:M'); // mantener no cuenta con scroll
});

test('buildButtonCfg TH2: la larga de teclado lleva modificadores; el tipo cruzado no mezcla campos', () => {
  expect(P.buildButtonCfg({
    code: 'BR', tipo: 'M', modo: 'T', mouseAction: '1', tipoLargaPropio: true,
    largo: { tipo: 'K', key: 'c', ctrl: true, shift: true, mouseAction: '2', mantener: true }, umbral: 0,
  })).toBe('CFG:BR:M:T:0:1:-:-:c:CS:0:0:K');
});

test('buildButtonCfg: sin tipoLargaPropio (TH1) el tipo de la larga es el de la corta y no hay token final', () => {
  expect(P.buildButtonCfg({
    code: 'BR', tipo: 'M', modo: 'T', mouseAction: '1',
    largo: { tipo: 'K', key: 'ENTER', mouseAction: '2' }, umbral: 400, // el tipo propio se ignora
  })).toBe('CFG:BR:M:T:0:1:-:-:2:0:0:400');
});

test('buildButtonCfg: TH2 con el botón desactivado o fuera de modo T no manda TIPO_LARGA', () => {
  expect(P.buildButtonCfg({ code: 'BR', tipo: 'X', modo: 'T', tipoLargaPropio: true, largo: { tipo: 'K' } }))
    .toBe('CFG:BR:X:P:0:0:-:-');
  expect(P.buildButtonCfg({ code: 'BR', tipo: 'K', modo: 'R', key: 'a', tipoLargaPropio: true, largo: { tipo: 'M' } }))
    .toBe('CFG:BR:K:R:0:a:-:-');
});

test('describeDeviceError: ERR:TYPELARGA se muestra como mensaje legible', () => {
  expect(typeof P.describeDeviceError('ERR:TYPELARGA')).toBe('string');
  expect(P.describeDeviceError('ERR:TYPELARGA')).toContain('Tipo');
});
