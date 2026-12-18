import { describe, expect, it, vi } from 'vitest';
import { shouldRegisterServiceWorker } from '../../src/io/serviceWorker';

const nav = { serviceWorker: { register: vi.fn() } };

describe('copia offline dell’app', () => {
  it('si registra sul sito pubblicato (https) in produzione', () => {
    expect(shouldRegisterServiceWorker({ prod: true, protocol: 'https:', navigator: nav, insideClaude: false })).toBe(true);
  });

  it('non si registra in sviluppo, su http, dentro la pagina di Claude o senza supporto', () => {
    expect(shouldRegisterServiceWorker({ prod: false, protocol: 'https:', navigator: nav, insideClaude: false })).toBe(false);
    expect(shouldRegisterServiceWorker({ prod: true, protocol: 'http:', navigator: nav, insideClaude: false })).toBe(false);
    expect(shouldRegisterServiceWorker({ prod: true, protocol: 'https:', navigator: nav, insideClaude: true })).toBe(false);
    expect(shouldRegisterServiceWorker({ prod: true, protocol: 'https:', navigator: {}, insideClaude: false })).toBe(false);
  });
});
