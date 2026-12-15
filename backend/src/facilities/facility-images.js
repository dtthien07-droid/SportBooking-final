'use strict';

function isCover(value) {
  return value === true || Number(value) === 1;
}

function resolveFacilityCover(images, legacyImageUrl) {
  if (Array.isArray(images)) {
    const cover = images.find((image) => isCover(image.is_cover)
      && typeof image.url === 'string' && image.url.trim());
    if (cover) return cover.url;
  }
  return typeof legacyImageUrl === 'string' && legacyImageUrl.trim()
    ? legacyImageUrl
    : null;
}

function attachFacilityImages(rows, images) {
  const grouped = new Map();
  for (const image of images) {
    const key = String(image.facility_id);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push({
      url: image.url,
      sort_order: Number(image.sort_order),
      is_cover: isCover(image.is_cover)
    });
  }
  for (const row of rows) {
    const stored = grouped.get(String(row.id));
    row.images = stored?.length ? stored : row.image_url ? [{
      url: row.image_url,
      sort_order: 0,
      is_cover: true
    }] : [];
    if (stored?.length && !stored.some((image) => image.is_cover)
        && typeof row.image_url === 'string' && row.image_url.trim()) {
      const legacyCover = stored.find((image) => image.url === row.image_url);
      if (legacyCover) {
        legacyCover.is_cover = true;
      } else {
        row.images.push({
          url: row.image_url,
          sort_order: Math.max(...stored.map((image) => image.sort_order), -1) + 1,
          is_cover: true
        });
      }
    }
    row.image_url = resolveFacilityCover(row.images, row.image_url);
  }
}

module.exports = { attachFacilityImages, resolveFacilityCover };
