# Online shop backend

NestJS, Prisma and PostgreSQL 17. Work in progress.

## Requirements

- Node.js 22
- pnpm
- Docker

## Run locally

From the repository root, start PostgreSQL:

```bash
docker compose up -d
```

Then, in `backend/`:

```bash
cp .env.example .env
pnpm install
pnpm prisma generate
pnpm prisma migrate deploy
pnpm start:dev
```

The API listens on the `PORT` from `.env`. Check it with `GET /health`.

## Tests

Unit tests:

```bash
pnpm test
```

End-to-end tests run against a separate `shop_test` database and truncate its tables. Create it once, from the repository root:

```bash
docker compose exec postgres createdb -U owner shop_test
```

Then, in `backend/`:

```bash
DATABASE_URL=postgresql://owner:owner@localhost:5432/shop_test pnpm prisma migrate deploy
pnpm test:e2e
```

The suites describe the planned features and fail until those are implemented. The API and schema contract they expect is in [test/kit/CONTRACT.md](test/kit/CONTRACT.md).
