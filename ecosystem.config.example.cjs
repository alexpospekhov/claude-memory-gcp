// Example PM2 configuration for claude-memory-gcp
// Copy to ecosystem.config.cjs and update paths for your environment

module.exports = {
  apps: [
    {
      name: 'claude-memory-gcp',
      script: 'dist/index.js',
      cwd: '/path/to/claude-memory-gcp',

      // Environment
      env: {
        NODE_ENV: 'production',
        GOOGLE_CLOUD_PROJECT: 'your-project-id',
        // CLAUDE_MEMORY_DB_URL: 'postgresql://...' // or use Secret Manager
      },

      // Restart policy
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      restart_delay: 5000,

      // Memory limit
      max_memory_restart: '256M',

      // Logging
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss',

      watch: false,
    },
  ],
};
