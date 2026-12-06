import { Router, Request, Response } from 'express';
import { catalogService } from '../services/catalogService.js';

export const catalogRouter = Router();

/**
 * POST /api/v1/catalog/extract
 * Extracts product metadata, images, and category from any online store URL
 */
catalogRouter.post('/extract', async (req: Request, res: Response) => {
  try {
    const { url } = req.body;
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ success: false, error: 'Valid URL is required' });
    }

    const product = await catalogService.extractFromUrl(url);
    res.json({
      success: true,
      data: product,
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to extract product catalog data',
    });
  }
});

/**
 * GET /api/v1/catalog/proxy-image?url=...
 * Proxies external e-commerce images with CORS headers for browser Canvas/WebGL inspection
 */
catalogRouter.get('/proxy-image', async (req: Request, res: Response) => {
  const imageUrl = req.query.url as string;
  if (!imageUrl || !imageUrl.startsWith('http')) {
    return res.status(400).json({ success: false, error: 'Valid image url required' });
  }

  try {
    const parsed = new URL(imageUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return res.status(400).json({ success: false, error: 'Invalid protocol' });
    }

    const upstream = await fetch(imageUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
      },
    });

    if (!upstream.ok) {
      return res.status(upstream.status).send('Failed to fetch upstream image');
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    const arrayBuffer = await upstream.arrayBuffer();
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.send(Buffer.from(arrayBuffer));
  } catch (error: any) {
    res.status(502).json({
      success: false,
      error: error.message || 'Image proxy failed',
    });
  }
});
