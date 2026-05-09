import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fsState = {
  files: ['0001_first.sql', '0002_second.sql'] as string[],
  contents: {
    '0001_first.sql':  'CREATE TABLE foo (id INT);',
    '0002_second.sql': 'CREATE TABLE bar (id INT);',
  } as Record<string, string>,
}

let queries: { sql: string; params?: unknown[] }[] = []
let appliedRows: { filename: string; checksum: string }[] = []
const releasedClients: number[] = []
let clientId = 0

function recordingPool() {
  return {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      queries.push({ sql, params })
      const text = typeof sql === 'string' ? sql : ''
      if (text.includes('SELECT filename, checksum FROM')) {
        return { rows: appliedRows }
      }
      return { rows: [] }
    }),
    connect: vi.fn(async () => {
      const id = ++clientId
      return {
        query: vi.fn(async (sql: string, params?: unknown[]) => {
          queries.push({ sql, params })
          if (typeof sql === 'string' && sql.startsWith('INSERT INTO _migrations')) {
            const [filename, checksum] = (params ?? []) as string[]
            appliedRows.push({ filename, checksum })
          }
          return { rows: [] }
        }),
        release: vi.fn(() => releasedClients.push(id)),
      }
    }),
  }
}

vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
  return {
    ...actual,
    readdirSync: vi.fn(() => fsState.files),
    readFileSync: vi.fn((path: string) => {
      const name = String(path).split('/').pop()!
      return fsState.contents[name] ?? ''
    }),
  }
})

vi.mock('../config/db.js', () => ({
  default: recordingPool(),
}))

describe('migration runner', () => {
  beforeEach(() => {
    queries = []
    appliedRows = []
    releasedClients.length = 0
    clientId = 0
    fsState.files = ['0001_first.sql', '0002_second.sql']
    fsState.contents = {
      '0001_first.sql':  'CREATE TABLE foo (id INT);',
      '0002_second.sql': 'CREATE TABLE bar (id INT);',
    }
    vi.resetModules()
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  it('applies migrations in alphanumeric order and records them', async () => {
    vi.doMock('../config/db.js', () => ({ default: recordingPool() }))
    const { runMigrations } = await import('../db/migrate.js')

    await runMigrations()

    const inserted = queries.filter((q) => q.sql.startsWith('INSERT INTO _migrations'))
    expect(inserted).toHaveLength(2)
    expect(inserted[0].params?.[0]).toBe('0001_first.sql')
    expect(inserted[1].params?.[0]).toBe('0002_second.sql')

    const begins = queries.filter((q) => q.sql === 'BEGIN').length
    const commits = queries.filter((q) => q.sql === 'COMMIT').length
    expect(begins).toBe(2)
    expect(commits).toBe(2)
  })

  it('is idempotent on second run when checksums match', async () => {
    vi.doMock('../config/db.js', () => ({ default: recordingPool() }))
    const { runMigrations } = await import('../db/migrate.js')

    await runMigrations()
    const insertsAfterFirst = queries.filter((q) => q.sql.startsWith('INSERT INTO _migrations')).length
    expect(insertsAfterFirst).toBe(2)

    queries = []
    await runMigrations()
    const insertsAfterSecond = queries.filter((q) => q.sql.startsWith('INSERT INTO _migrations')).length
    expect(insertsAfterSecond).toBe(0)
  })

  it('throws when an applied migration\'s checksum drifts', async () => {
    vi.doMock('../config/db.js', () => ({ default: recordingPool() }))
    const { runMigrations } = await import('../db/migrate.js')

    await runMigrations()

    fsState.contents['0001_first.sql'] = 'CREATE TABLE foo (id INT, name TEXT);'

    await expect(runMigrations()).rejects.toThrow(/checksum changed/)
  })

  it('rolls back on failure and surfaces a wrapped error', async () => {
    fsState.files = ['0001_bad.sql']
    fsState.contents = { '0001_bad.sql': 'INTENTIONAL FAILURE' }

    const failingPool = {
      query: vi.fn(async (sql: string) => {
        queries.push({ sql })
        if (sql.includes('SELECT filename, checksum FROM')) return { rows: [] }
        return { rows: [] }
      }),
      connect: vi.fn(async () => {
        const id = ++clientId
        return {
          query: vi.fn(async (sql: string) => {
            queries.push({ sql })
            if (sql === 'INTENTIONAL FAILURE') throw new Error('boom')
            return { rows: [] }
          }),
          release: vi.fn(() => releasedClients.push(id)),
        }
      }),
    }
    vi.doMock('../config/db.js', () => ({ default: failingPool }))

    const { runMigrations } = await import('../db/migrate.js')
    await expect(runMigrations()).rejects.toThrow(/Migration 0001_bad\.sql failed/)
    expect(queries.some((q) => q.sql === 'ROLLBACK')).toBe(true)
    expect(releasedClients).toHaveLength(1)
  })
})
