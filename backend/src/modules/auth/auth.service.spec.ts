import { compare } from 'bcryptjs';
import { AuthService } from './auth.service';

jest.mock('bcryptjs', () => ({
  compare: jest.fn(() => Promise.resolve(false)),
  hash: jest.fn(() => Promise.resolve('$2b$12$dummy')),
}));

describe('AuthService.login', () => {
  const limiter = {
    isBlocked: jest.fn(() => Promise.resolve(0)),
    hit: jest.fn(() => Promise.resolve({ allowed: true, retryAfter: 0 })),
    reset: jest.fn(),
  };
  const prisma = { user: { findUnique: jest.fn(() => Promise.resolve(null)) } };
  const service = new AuthService(
    prisma as never,
    {} as never,
    {} as never,
    limiter as never,
  );

  it('spends a password comparison even when the email is unknown, so timing does not reveal accounts', async () => {
    await expect(
      service.login(
        { email: 'nobody@test.local', password: 'whatever-1' },
        '10.0.0.1',
      ),
    ).rejects.toMatchObject({ status: 401 });

    expect(compare).toHaveBeenCalledWith('whatever-1', '$2b$12$dummy');
    expect(limiter.hit).toHaveBeenCalledTimes(2);
  });
});
