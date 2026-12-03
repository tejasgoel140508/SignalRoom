import type { NextConfig } from 'next';
const config: NextConfig = { serverExternalPackages: ['pg'], output: 'standalone', outputFileTracingIncludes:{'/api/**/*':['./database/schema.sql']} };
export default config;
