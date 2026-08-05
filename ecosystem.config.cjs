module.exports = {
  apps: [
    {
      name: "wasender",
      script: "dist/index.js",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_restarts: 20,
      min_uptime: "30s",
      restart_delay: 5000,
      out_file: "logs/out.log",
      error_file: "logs/error.log",
      time: true,
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
