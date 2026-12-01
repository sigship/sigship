const { execSync } = require('child_process');
execSync(`npm run ${process.argv[2]}`, { stdio: 'inherit' });
