import { v2 as cloudinary } from 'cloudinary';

// Patient photos and X-rays live on Cloudinary as "authenticated" assets:
// they are not reachable by public URL, only through signed URLs that the
// API hands out to users allowed to see that patient.

const configured = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET,
);

if (configured) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export const isStorageConfigured = () => configured;

const FOLDER = process.env.CLOUDINARY_FOLDER || 'dental-clinic';

export const uploadBuffer = (buffer, { patientId }) =>
  new Promise((resolve, reject) => {
    // PDFs are stored as "image" assets so Cloudinary can render a thumbnail.
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `${FOLDER}/patients/${patientId}`,
        type: 'authenticated',
        resource_type: 'image',
        use_filename: false,
        unique_filename: true,
      },
      (error, result) => (error ? reject(error) : resolve(result)),
    );
    stream.end(buffer);
  });

export const signedUrl = (file, { thumbnail = false } = {}) => {
  if (!file.publicId) return file.url; // external link (CT)
  return cloudinary.url(file.publicId, {
    type: 'authenticated',
    resource_type: file.resourceType || 'image',
    sign_url: true,
    secure: true,
    // Browsers can't show HEIC (iPhone photos): deliver those as JPG.
    ...(file.format ? { format: (thumbnail && file.format === 'pdf') || ['heic', 'heif'].includes(file.format) ? 'jpg' : file.format } : {}),
    ...(thumbnail ? { transformation: [{ width: 400, height: 300, crop: 'fill', page: 1 }] } : {}),
  });
};
