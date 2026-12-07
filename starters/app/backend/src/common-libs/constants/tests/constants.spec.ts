import constants, { secondsToMs, wholeNumber } from '..';

describe('constants: times given in seconds in the environment', () => {
  it('seconds in, milliseconds out', () => {
    expect(secondsToMs('15', 60)).toBe(15_000);
  });
  it('not set or left blank: the default', () => {
    expect(secondsToMs(undefined, 60)).toBe(60_000);
    expect(secondsToMs('', 60)).toBe(60_000);
  });
  it('wholeNumber: 0 is a real value (off), blank is the default', () => {
    expect(wholeNumber('0', 300)).toBe(0);
    expect(wholeNumber('', 300)).toBe(300);
    expect(wholeNumber(undefined, 300)).toBe(300);
  });
  it('trust proxy is off by default', () => {
    expect(constants().app.trustProxyHops).toBe(0);
  });
  it('session default: 60 seconds of cache', () => {
    expect(constants().session.cacheTtlMs).toBe(60_000);
  });
});
