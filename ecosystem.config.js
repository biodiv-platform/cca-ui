// run `pm2 start` in root directory to run this app in a cluster mode

module.exports = {
  apps: [
    {
      name: "cca",
      script: "pnpm",
      args: "serve",
      interpreter: "none",
      instances: "max",
      exec_mode: "cluster"
    }
  ]
};
