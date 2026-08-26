/* ==========================================================================
   Toolshed — ad placement specifications

   Sizes and safe zones for the placements creative actually ships into.
   Safe-zone insets are the areas each platform's own UI covers: profile row
   and caption at the top, action buttons down the right, CTA bar at the
   bottom. Anything inside those insets is at risk of being obscured, which is
   why text placed by eye in a square canvas so often gets clipped in a Story.
   ========================================================================== */

window.TS = window.TS || {};

TS.placements = [
  { id: 'ig-feed-square', group: 'Instagram', name: 'Feed (square)',
    w: 1080, h: 1080, chrome: 'ig-feed',
    safe: { t: 0, r: 0, b: 0, l: 0 },
    note: 'The safest single asset. Crops least across surfaces.' },

  { id: 'ig-feed-portrait', group: 'Instagram', name: 'Feed (portrait)',
    w: 1080, h: 1350, chrome: 'ig-feed',
    safe: { t: 0, r: 0, b: 0, l: 0 },
    note: 'Takes the most vertical space in feed. Best organic reach per impression.' },

  { id: 'ig-story', group: 'Instagram', name: 'Story / Reel',
    w: 1080, h: 1920, chrome: 'story',
    safe: { t: 250, r: 90, b: 350, l: 60 },
    note: 'Top 250px carries the profile row; the bottom 350px is the reply bar and CTA.' },

  { id: 'fb-feed', group: 'Facebook', name: 'Feed',
    w: 1200, h: 1500, chrome: 'fb-feed',
    safe: { t: 0, r: 0, b: 0, l: 0 },
    note: '4:5 is the tallest Facebook will show in feed without cropping.' },

  { id: 'fb-story', group: 'Facebook', name: 'Story',
    w: 1080, h: 1920, chrome: 'story',
    safe: { t: 250, r: 90, b: 350, l: 60 },
    note: 'Same geometry as Instagram Stories.' },

  { id: 'tiktok', group: 'TikTok', name: 'In-feed video / cover',
    w: 1080, h: 1920, chrome: 'tiktok',
    safe: { t: 130, r: 160, b: 500, l: 60 },
    note: 'The heaviest UI of any placement: the caption block and action rail cover a lot.' },

  { id: 'yt-thumb', group: 'YouTube', name: 'Thumbnail',
    w: 1280, h: 720, chrome: 'yt-thumb',
    safe: { t: 0, r: 0, b: 90, l: 0 },
    note: 'The duration badge sits bottom-right. Thumbnails are usually viewed under 360px wide.' },

  { id: 'yt-short', group: 'YouTube', name: 'Shorts',
    w: 1080, h: 1920, chrome: 'story',
    safe: { t: 180, r: 150, b: 420, l: 60 },
    note: 'Title and channel row sit low; the action rail runs down the right.' },

  { id: 'li-feed', group: 'LinkedIn', name: 'Feed',
    w: 1200, h: 1200, chrome: 'li-feed',
    safe: { t: 0, r: 0, b: 0, l: 0 },
    note: 'Square performs better than landscape in the LinkedIn feed.' },

  { id: 'x-feed', group: 'X', name: 'Feed image',
    w: 1600, h: 900, chrome: 'x-feed',
    safe: { t: 0, r: 0, b: 0, l: 0 },
    note: '16:9. Anything taller is centre-cropped in timeline.' },

  { id: 'pin', group: 'Pinterest', name: 'Standard pin',
    w: 1000, h: 1500, chrome: 'pin',
    safe: { t: 0, r: 0, b: 0, l: 0 },
    note: '2:3 is the only ratio Pinterest shows uncropped.' },

  { id: 'email-hero', group: 'Email', name: 'Header image',
    w: 1200, h: 600, chrome: 'plain',
    safe: { t: 0, r: 0, b: 0, l: 0 },
    note: 'Keep text out of it — many clients block images by default.' },

  { id: 'og', group: 'Web', name: 'Open Graph / link preview',
    w: 1200, h: 630, chrome: 'plain',
    safe: { t: 0, r: 0, b: 0, l: 0 },
    note: 'Used by Facebook, LinkedIn, Slack, WhatsApp and iMessage link previews.' }
];

TS.placementGroups = function () {
  var groups = [];
  TS.placements.forEach(function (p) {
    var g = groups.filter(function (x) { return x.name === p.group; })[0];
    if (!g) { g = { name: p.group, items: [] }; groups.push(g); }
    g.items.push(p);
  });
  return groups;
};

/**
 * Cover-fit a source image into a target box, matching how every one of these
 * platforms crops: fill the frame, centre on the focal point, never letterbox.
 * focal is {x, y} in 0..1 across the source image.
 */
TS.coverFit = function (srcW, srcH, dstW, dstH, focal) {
  focal = focal || { x: 0.5, y: 0.5 };
  var scale = Math.max(dstW / srcW, dstH / srcH);
  var w = srcW * scale, h = srcH * scale;
  var x = (dstW - w) * focal.x;
  var y = (dstH - h) * focal.y;
  return { x: x, y: y, w: w, h: h, scale: scale,
           cropX: (w - dstW) / w, cropY: (h - dstH) / h };
};
