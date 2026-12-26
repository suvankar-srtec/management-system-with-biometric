/** @type {import('next').NextConfig} */
const nextConfig={
 output:'standalone',
 experimental:{cssChunking:'graph'},
 // QR passes shape text using these bundled fonts on the server.
 outputFileTracingIncludes:{'/api/*':['./assets/fonts/**/*']},
};
export default nextConfig;
