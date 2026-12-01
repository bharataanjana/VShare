import express from 'express';
import Interaction from '../models/Interaction.js';
import Video from '../models/Video.js';
import { protect, optionalAuth } from '../middleware/auth.js';
import { isValidId } from '../utils/validators.js';

const router = express.Router();

// POST /api/interactions/:videoId
router.post('/:videoId', protect, async (req, res) => {
  try {
    const { videoId } = req.params;
    if (!isValidId(videoId)) {
      return res.status(400).json({ message: 'Invalid video ID' });
    }

    const { type } = req.body;
    if (!['like', 'dislike'].includes(type)) {
      return res.status(400).json({ message: 'Type must be like or dislike' });
    }

    const video = await Video.findById(videoId);
    if (!video) {
      return res.status(404).json({ message: 'Video not found' });
    }

    const userId = req.user._id;
    const existing = await Interaction.findOne({ userId, videoId });
    let userInteraction = type;

    if (existing) {
      if (existing.type === type) {
        await Interaction.findByIdAndDelete(existing._id);
        const field = type === 'like' ? 'likesCount' : 'dislikesCount';
        await Video.findByIdAndUpdate(videoId, { $inc: { [field]: -1 } });
        userInteraction = null;
      } else {
        existing.type = type;
        await existing.save();
        const inc = type === 'like'
          ? { likesCount: 1, dislikesCount: -1 }
          : { likesCount: -1, dislikesCount: 1 };
        await Video.findByIdAndUpdate(videoId, { $inc: inc });
      }
    } else {
      await Interaction.create({ userId, videoId, type });
      const field = type === 'like' ? 'likesCount' : 'dislikesCount';
      await Video.findByIdAndUpdate(videoId, { $inc: { [field]: 1 } });
    }

    const updated = await Video.findById(videoId);
    return res.json({
      userInteraction,
      likesCount: Math.max(0, updated?.likesCount || 0),
      dislikesCount: Math.max(0, updated?.dislikesCount || 0)
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/interactions/:videoId/status
router.get('/:videoId/status', optionalAuth, async (req, res) => {
  try {
    if (!isValidId(req.params.videoId)) {
      return res.status(400).json({ message: 'Invalid video ID' });
    }

    const video = await Video.findById(req.params.videoId);
    if (!video) return res.status(404).json({ message: 'Video not found' });

    let userInteraction = null;
    if (req.user) {
      const existing = await Interaction.findOne({ userId: req.user._id, videoId: req.params.videoId });
      if (existing) userInteraction = existing.type;
    }

    res.json({
      userInteraction,
      likesCount: video.likesCount,
      dislikesCount: video.dislikesCount
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
