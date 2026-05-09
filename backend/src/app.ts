import './config/validateEnv.js'
import express, { Request, Response } from 'express'
import { createServer } from 'node:http'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import userRoutes from './routes/user.js'
import authRoutes from './routes/auth.js'
import zoneRoutes from './routes/zone.js'
import cameraRoutes from './routes/camera.js'
import violationRoutes from './routes/violation.js'
import webhookRoutes from './routes/webhook.js'
import systemRoutes from './routes/system.js'
import pool from './config/db.js'
import { runMigrations } from './db/migrate.js'
import swaggerUi from 'swagger-ui-express'
import swaggerJsdoc from 'swagger-jsdoc'
import { initializeRealtime } from './realtime/ws.js'
import { startSnapshotRetentionJob } from './jobs/snapshotRetention.js'

function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

function requirePositiveNumberEnv(name: string): number {
  const value = requireEnv(name)
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number`)
  }
  return parsed
}

const swaggerServerUrl = requireEnv('SWAGGER_SERVER_URL')

const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'PPE Monitoring API',
      version: '1.0.0',
      description: 'API documentation for the PPE Monitoring system',
    },
    servers: [
      {
        url: swaggerServerUrl,
        description: 'Development server',
      },
    ],
  },
  apis: ['./src/routes/*.ts'], // Path to the API route files
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);

const app = express()
const server = createServer(app)
const corsOrigins = requireEnv('CORS_ORIGINS')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
)
app.use(express.json())
app.use(cookieParser())

/** Liveness for orchestration (DB connectivity only). */
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const client = await pool.connect()
    try {
      await client.query('SELECT 1')
    } finally {
      client.release()
    }
    res.json({ ok: true })
  } catch {
    res.status(503).json({ ok: false })
  }
})

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use('/api/auth', authRoutes)
app.use('/api/users', userRoutes)
app.use('/api/zones', zoneRoutes)
app.use('/api/cameras', cameraRoutes)
app.use('/api/violations', violationRoutes)
app.use('/api/webhooks', webhookRoutes)
app.use('/api/system', systemRoutes)

app.get('/', (_req: Request, res: Response) => {
  res.send('Hello World!')
})

const port = requirePositiveNumberEnv('PORT')

async function bootstrap(): Promise<void> {
  try {
    const client = await pool.connect()
    client.release()
    console.log('Database connected successfully')

    await runMigrations()
    console.log('Database migrations up to date')

    initializeRealtime(server)
    startSnapshotRetentionJob()
    server.listen(port, '0.0.0.0', () => {
      console.log(`Server is running on http://0.0.0.0:${port}`)
    })
  } catch (err) {
    console.error('Failed to start server:', err)
    const errText = err instanceof Error ? `${err.message} ${String(err)}` : String(err)
    const hint = /timeout|ECHECKOUTTIMEOUT|ECONNREFUSED|ENOTFOUND|network|SSL/i.test(errText)
    if (hint) {
      console.error(
        'Database connection failed: use Supabase → Project Settings → Database and copy the URI or Session pooler fields for this project (host and postgres.<project_ref> user are project-specific). Ensure the project is not paused.',
      )
    }
    process.exit(1)
  }
}

bootstrap()
