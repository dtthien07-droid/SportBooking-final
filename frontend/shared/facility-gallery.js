'use strict';

(function exposeFacilityGallery(root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingFacilityGallery = api;
}(typeof window === 'undefined' ? null : window, (root) => {
  function safeImageUrl(value, baseUrl = root?.location?.origin) {
    if (typeof value !== 'string' || value.trim() === '') return null;
    try {
      const url = baseUrl ? new URL(value, baseUrl) : new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
    } catch {
      return null;
    }
  }

  function isCover(image) {
    return image?.is_cover === true || image?.is_cover === 1;
  }

  function sortOrder(image) {
    const value = Number(image?.sort_order);
    return Number.isFinite(value) ? value : 0;
  }

  function buildFacilityGallery(facility, baseUrl = root?.location?.origin) {
    const images = Array.isArray(facility?.images)
      ? [...facility.images]
        .sort((left, right) => Number(isCover(right)) - Number(isCover(left))
          || sortOrder(left) - sortOrder(right))
        .map((image) => ({
          isCover: isCover(image),
          url: safeImageUrl(image?.url, baseUrl)
        }))
        .filter((image) => image.url)
      : [];
    const coverUrl = safeImageUrl(facility?.image_url, baseUrl);
    const primaryImageUrl = coverUrl
      || images.find((image) => image.isCover)?.url
      || images[0]?.url
      || null;

    return {
      primaryImageUrl,
      additionalImageUrls: images
        .filter((image) => image.url !== primaryImageUrl)
        .map((image) => image.url)
    };
  }

  return { buildFacilityGallery, safeImageUrl };
}));
