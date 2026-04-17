import 'dotenv/config'
import express, { Request, Response } from 'express'
import cookieParser from 'cookie-parser'
import userRoutes from './routes/user.js'
import authRoutes from './routes/auth.js'
import zoneRoutes from './routes/zone.js'
import cameraRoutes from './routes/camera.js'
import violationRoutes from './routes/violation.js'
import pool from './config/db.js'
import swaggerUi from 'swagger-ui-express'
import swaggerJsdoc from 'swagger-jsdoc'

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
        url: 'http://localhost:3000/api',
        description: 'Development server',
      },
    ],
  },
  apis: ['./src/routes/*.ts'], // Path to the API route files
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);

const app = express()
app.use(express.json())
app.use(cookieParser())
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use('/api/auth', authRoutes)
app.use('/api/users', userRoutes)
app.use('/api/zones', zoneRoutes)
app.use('/api/cameras', cameraRoutes)
app.use('/api/violations', violationRoutes)

app.get('/', (_req: Request, res: Response) => {
  res.send('Hello World!')
})

const port = Number(process.env.PORT) || 3000

async function bootstrap(): Promise<void> {
  try {
    const client = await pool.connect()
    client.release()
    console.log('Database connected successfully')

    app.listen(port, () => {
      console.log(`Server is running on http://localhost:${port}`)
    })
  } catch (err) {
    console.error('Failed to start server:', err)
    process.exit(1)
  }
}

bootstrap()
