# Cloudfront Static Website CDK Stack

This is light-weight CDK stack to deploy frontend static websites, pointing to `dist/` folder in the parent directory.

## Production Deployment

```bash
npm install
npm run build
ada credentials update --account=112008460156 --role=Admin --once --provider=isengard
npm run cdk:bootstrap
npm run cdk:deploy
```
