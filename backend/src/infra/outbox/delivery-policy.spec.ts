import { backoffSeconds, MAX_ATTEMPTS } from './delivery-policy';

describe('backoffSeconds', () => {
  afterEach(() => jest.restoreAllMocks());

  it('spreads retries between half and all of the exponential delay', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    expect(backoffSeconds(3)).toBe(20);
    jest.spyOn(Math, 'random').mockReturnValue(0.999);
    expect(backoffSeconds(3)).toBeGreaterThan(39);
    expect(backoffSeconds(3)).toBeLessThanOrEqual(40);
  });

  it('gives two messages that failed together different retry times', () => {
    const delays = new Set(Array.from({ length: 20 }, () => backoffSeconds(8)));
    expect(delays.size).toBeGreaterThan(1);
  });

  it('never waits more than an hour', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.999);
    expect(backoffSeconds(30)).toBeLessThanOrEqual(3600);
  });

  it('keeps retrying for at least a day even with the shortest delays', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const total = Array.from({ length: MAX_ATTEMPTS - 1 }, (_, i) =>
      backoffSeconds(i + 1),
    ).reduce((sum, s) => sum + s, 0);
    expect(total).toBeGreaterThan(24 * 3600);
  });
});
