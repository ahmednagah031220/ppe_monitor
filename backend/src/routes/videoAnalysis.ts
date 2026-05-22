import express, { Router } from 'express'

import {
  getVideoPlayback,
  postAnalyzeUploadStream,
  postAnalyzeVideoFile,
  postAnalyzeVideoStream,
  postEstimateVideoFrames,
  postProcessVideoFrame,
  postResetVideoAnalysisSession,
} from '../controllers/videoAnalysisController.js'
import { authenticate } from '../middleware/auth.js'
import { streamVideoUploadToTemp } from '../middleware/streamVideoUpload.js'

const router = Router()

router.post(
  '/analyze/upload/stream',
  authenticate,
  streamVideoUploadToTemp,
  postAnalyzeUploadStream,
)

router.get('/playback/:id', authenticate, getVideoPlayback)

router.use(express.json({ limit: '12mb' }))

router.post('/analyze', authenticate, postAnalyzeVideoFile)
router.post('/analyze/stream', authenticate, postAnalyzeVideoStream)
router.post('/process-frame', authenticate, postProcessVideoFrame)
router.post('/estimate', authenticate, postEstimateVideoFrames)
router.post('/session/reset', authenticate, postResetVideoAnalysisSession)

export default router
