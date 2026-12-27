// @ts-check
/**
 * Estado compartido de la UI. Un único objeto `S`.
 *
 * `cfg` es la configuración que se muestra y edita (ver src/model.js); `devCfg` es lo
 * crudo que devolvió GETALL, solo mientras se lee.
 */
import * as Protocol from '../protocol.js';

export const S = {
  /** Producto activo (objeto de `PRODUCTS`) o `null`. */
  prod: /** @type {any} */ (null),
  /** Transporte elegido: `'usb'` | `'ble'`. */
  connType: /** @type {'usb'|'ble'} */ ('usb'),
  /** ¿Hay un dispositivo conectado? */
  connected: false,
  /** Handle del transporte activo `{ send, close }` o `null`. */
  conn: /** @type {any} */ (null),
  /** Versión de firmware informada por WHO (texto) o `''`. */
  fw: '',
  /**
   * Qué sabe hacer el firmware conectado (corta y larga, tipo propio para la larga). Se
   * recalcula en cada conexión y vuelve a legacy al desconectar. Toda la UI y todo `CFG:`
   * dependen de esto, nunca de comparar la versión a mano.
   * @type {import('../protocol.js').Caps}
   */
  caps: Protocol.CAPS_LEGACY,
  /** Sistema de la computadora donde se USA el dispositivo (solo cambia los nombres de teclas). */
  target: /** @type {'win'|'mac'} */ ('win'),
  /** Configuración mostrada y editada. */
  cfg: /** @type {{ btns: Record<string, any>, arrows: any }} */ ({ btns: {}, arrows: { fmode: 1, orient: 0, vel: 25, acel: true } }),
  /** Código del botón elegido en la barra lateral. */
  selected: '',
  /** Lectura cruda de GETALL. */
  devCfg: Protocol.emptyCfg(),
};
