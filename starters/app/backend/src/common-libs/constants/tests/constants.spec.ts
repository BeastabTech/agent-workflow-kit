import constants, { secondsToMs } from '..';

describe('constants: times given in seconds in the environment', () => {
  it('seconds in, milliseconds out', () => {
    expect(secondsToMs('15', 60)).toBe(15_000);
  });
  it('not set or left blank: the default', () => {
    expect(secondsToMs(undefined, 60)).toBe(60_000);
    expect(secondsToMs('', 60)).toBe(60_000);
  });
  it('session default: 60 seconds of cache', () => {
    expect(constants().session.cacheTtlMs).toBe(60_000);
  });
});
