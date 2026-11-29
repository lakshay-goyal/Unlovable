import { config } from 'dotenv';
import { Template, defaultBuildLogger } from 'e2b';

import { templates } from './template';

config({ path: '../.env', quiet: true });

const [, , environment, templateName] = process.argv;

async function main() {
  if (environment !== 'dev' && environment !== 'prod') {
    throw new Error('Usage: tsx build.one.ts <dev|prod> <vite|next>');
  }

  const item = templates.find((template) => template.name === templateName);

  if (!item) {
    throw new Error('Usage: tsx build.one.ts <dev|prod> <vite|next>');
  }

  await Template.build(item.template, {
    alias: environment === 'prod' ? item.prodAlias : item.devAlias,
    onBuildLogs: defaultBuildLogger(),
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
