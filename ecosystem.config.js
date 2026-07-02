module.exports = {
  apps: [{
    name: 'dayydl',
    script: 'server.js',
    cwd: __dirname,
    env: {
      PORT: 3000,
      NODE_ENV: 'production',
    },
    instances: 1,
    exec_mode: 'fork',
    watch: false,
    max_memory_restart: '256M',
    kill_timeout: 5000,
    listen_timeout: 3000,
    error_file: './logs/pm2-error.log',
    out_file: './logs/pm2-out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
  }],
};
