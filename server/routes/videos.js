import express from 'express';
import fs from 'fs';
import path from 'path';
import Video from '../models/Video.js';
import Comment from '../models/Comment.js';
import Interaction from '../models/Interaction.js';
import Watchlist from '../models/Watchlist.js';
import { protect, optionalAuth } from '../middleware/auth.js';
import { uploadMedia } from '../middleware/upload.js';
import { transcodeToHLS, generateThumbnail } from '../services/transcoder.js';
import { isValidId, escapeRegex } from '../utils/validators.js';

const router = express.Router();

const removeLocalFile = (relativeUrl) => {
  if (!relativeUrl || !relativeUrl.startsWith('/uploads/')) return;
  const fullPath = path.join(process.cwd(), relativeUrl.replace(/^\//, ''));
  fs.promises.unlink(fullPath).catch(() => {});
};

// GET /api/videos - feed with optional search, category, tag, and creator filters
router.get('/', async (req, res) => {
  try {
    const { search, category, tag, creator, sort } = req.query;
    const query = {};

    if (search && search.trim()) {
      const safe = escapeRegex(search.trim());
      query.$or = [
        { title: { $regex: safe, $options: 'i' } },
        { description: { $regex: safe, $options: 'i' } },
        { tags: { $in: [new RegExp(safe, 'i')] } }
      ];
    }

    if (category && category !== 'All') {
      query.category = category;
    }

    if (tag) {
      query.tags = { $in: [tag] };
    }

    if (creator) {
      if (!isValidId(creator)) {
        return res.status(400).json({ message: 'Invalid creator ID' });
      }
      query.creatorId = creator;
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'views') {
      sortOption = { viewsCount: -1 };
    } else if (sort === 'likes') {
      sortOption = { likesCount: -1 };
    }

    const videos = await Video.find(query)
      .populate('creatorId', 'username avatarUrl subscribersCount')
      .sort(sortOption)
      .limit(50);

    res.json(videos);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/videos/trending
router.get('/trending', async (req, res) => {
  try {
    const videos = await Video.find({ status: 'ready' })
      .populate('creatorId', 'username avatarUrl subscribersCount')
      .sort({ viewsCount: -1, likesCount: -1 })
      .limit(20);
    res.json(videos);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/videos/:id - get single video and increment view count
router.get('/:id', optionalAuth, async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid video ID' });
    }

    const video = await Video.findByIdAndUpdate(
      req.params.id,
      { $inc: { viewsCount: 1 } },
      { new: true }
    ).populate('creatorId', 'username avatarUrl subscribersCount bio channelBanner');

    if (!video) {
      return res.status(404).json({ message: 'Video not found' });
    }

    res.json(video);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/videos/upload - upload video and start background HLS transcoding
router.post(
  '/upload',
  protect,
  uploadMedia.fields([
    { name: 'video', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      if (!req.files || !req.files['video']) {
        return res.status(400).json({ message: 'Video file is required' });
      }

      const videoFile = req.files['video'][0];
      const thumbnailFile = req.files['thumbnail'] ? req.files['thumbnail'][0] : null;

      const { title, description, category, tags } = req.body;

      if (!title || !title.trim()) {
        return res.status(400).json({ message: 'Video title is required' });
      }

      const rawVideoUrl = `/${videoFile.path.replace(/\\/g, '/')}`;
      let thumbnailUrl = thumbnailFile ? `/${thumbnailFile.path.replace(/\\/g, '/')}` : '';

      let parsedTags = [];
      if (tags) {
        if (Array.isArray(tags)) {
          parsedTags = tags.map((t) => String(t).trim()).filter(Boolean);
        } else if (typeof tags === 'string') {
          parsedTags = tags.split(',').map((t) => t.trim()).filter(Boolean);
        }
      }

      if (!thumbnailUrl) {
        const thumbName = `thumb_${path.parse(videoFile.filename).name}.jpg`;
        thumbnailUrl = await generateThumbnail(videoFile.path, 'uploads/thumbnails', thumbName);
      }

      const video = await Video.create({
        title: title.trim(),
        description: description ? description.trim() : '',
        thumbnailUrl,
        rawVideoUrl,
        creatorId: req.user._id,
        category: category || 'Technology',
        tags: parsedTags,
        status: 'processing'
      });

      transcodeToHLS(videoFile.path, video._id).catch((err) => {
        console.error('[Transcode Worker Error]:', err);
      });

      const populatedVideo = await Video.findById(video._id).populate('creatorId', 'username avatarUrl');

      res.status(201).json({
        message: 'Video uploaded. Transcoding started in background.',
        video: populatedVideo
      });
    } catch (error) {
      console.error('[Upload Error]:', error);
      res.status(500).json({ message: error.message });
    }
  }
);

// PUT /api/videos/:id - update video metadata
router.put('/:id', protect, async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid video ID' });
    }

    const video = await Video.findById(req.params.id);
    if (!video) return res.status(404).json({ message: 'Video not found' });

    if (video.creatorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to edit this video' });
    }

    const { title, description, category, tags } = req.body;
    if (title !== undefined) {
      if (!title.trim()) return res.status(400).json({ message: 'Title cannot be empty' });
      video.title = title.trim();
    }
    if (description !== undefined) video.description = description;
    if (category) video.category = category;
    if (tags !== undefined) {
      video.tags = Array.isArray(tags)
        ? tags.map((t) => String(t).trim()).filter(Boolean)
        : String(tags).split(',').map((t) => t.trim()).filter(Boolean);
    }

    await video.save();
    res.json(video);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// DELETE /api/videos/:id - delete video and clean up stored media & references
router.delete('/:id', protect, async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid video ID' });
    }

    const video = await Video.findById(req.params.id);
    if (!video) return res.status(404).json({ message: 'Video not found' });

    if (video.creatorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to delete this video' });
    }

    await Promise.all([
      Video.findByIdAndDelete(req.params.id),
      Comment.deleteMany({ videoId: video._id }),
      Interaction.deleteMany({ videoId: video._id }),
      Watchlist.deleteMany({ videoId: video._id })
    ]);

    removeLocalFile(video.rawVideoUrl);
    removeLocalFile(video.thumbnailUrl);
    const hlsDir = path.join(process.cwd(), 'uploads', 'hls', video._id.toString());
    fs.promises.rm(hlsDir, { recursive: true, force: true }).catch(() => {});

    res.json({ message: 'Video removed successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
