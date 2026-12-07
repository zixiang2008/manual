import { googlePhotoSource, isGoogleMapsPage } from '../public/google-photo.js';

export const MAX_PLACE_PHOTOS = 5;
const mediaPath = /^\/media\/(?:community\/)?[\w-]+\.(?:jpe?g|png|webp|gif)$/i;

export function parsePhotoEdit(photos, coverIndex) {
  if (!Array.isArray(photos) || photos.length > MAX_PLACE_PHOTOS) throw new Error('每个地点最多五张照片');
  const index = coverIndex == null ? 0 : coverIndex;
  if (!Number.isInteger(index) || index < 0 || index >= Math.max(photos.length, 1)) throw new Error('封面照片位置无效');
  const seen = new Set();
  const entries = photos.map(value => {
    if (typeof value !== 'string') throw new Error('照片地址无效');
    value = googlePhotoSource(value) || value;
    if (seen.has(value)) throw new Error('照片地址无效或重复');
    seen.add(value);
    if (mediaPath.test(value)) return { url: value };
    if (value.startsWith('https://')) {
      if (isGoogleMapsPage(value)) throw new Error('请粘贴图片地址或包含照片的 Google 地图链接');
      const url = new URL(value);
      if (url.hostname && !url.username && !url.password) return { url: url.href };
    }
    const upload = value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!upload) throw new Error('仅支持 JPG、PNG、WebP 上传及 HTTPS 图片地址');
    const ext = upload[1] === 'jpeg' ? 'jpg' : upload[1];
    const bytes = Buffer.from(upload[2], 'base64');
    const valid = ext === 'jpg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 :
      ext === 'png' ? bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' :
      bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
    if (!valid || bytes.length > 1024 * 1024) throw new Error('上传图片格式无效或超过 1 MB');
    return { ext, bytes };
  });
  return { entries, coverIndex: index };
}
