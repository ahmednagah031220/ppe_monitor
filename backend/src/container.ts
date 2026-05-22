import pool from './config/db.js'
import { CameraRepository, cameraRepository } from './repositories/cameraRepository.js'
import { UserRepository, userRepository } from './repositories/userRepository.js'
import { ViolationRepository, violationRepository } from './repositories/violationRepository.js'
import { WebhookRepository, webhookRepository } from './repositories/webhookRepository.js'
import { ZoneRepository, zoneRepository } from './repositories/zoneRepository.js'
import {
  ViolationSessionService,
  violationSessionService,
} from './services/violationSessionService.js'

/**
 * Composition root (DIP). Expand as services move off inline `pool` usage.
 */
export type AppContainer = {
  db: typeof pool
  violationRepository: ViolationRepository
  violationSessionService: ViolationSessionService
  cameraRepository: CameraRepository
  zoneRepository: ZoneRepository
  webhookRepository: WebhookRepository
  userRepository: UserRepository
}

export const container: AppContainer = {
  db: pool,
  violationRepository,
  violationSessionService,
  cameraRepository,
  zoneRepository,
  webhookRepository,
  userRepository,
}
