import { config } from 'dotenv';
import { Template, defaultBuildLogger } from 'e2b';

import { templates } from './template';

config({ path: '../.env', quiet: true });

async function main() {
  for (const item of templates) {
    await Template.build(item.template, {
      alias: item.prodAlias,
      onBuildLogs: defaultBuildLogger(),
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
