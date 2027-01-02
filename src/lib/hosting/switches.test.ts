import { describe, expect, it } from 'vitest';
import { SWITCHES, switchedOn, switches } from './switches';

describe('the deployment switches', () => {
  it('are what is committed, and a test build may turn more on', () => {
    expect(switches({})).toEqual(SWITCHES);
    expect(switches({ SITE_SWITCHES: 'staticPages' })).toEqual({ ...SWITCHES, staticPages: true });
    expect(switches({ BUILD_TARGET: 'cloudflare', SITE_SWITCHES: ' staticPages , ' }).staticPages).toBe(true);
    expect(() => switches({ SITE_SWITCHES: 'staticpages' })).toThrow(/names staticpages; the switches are staticPages/);
    expect(switches({ SITE_SWITCHES: 'languageWorkers' }).languageWorkers).toEqual(['hi']);
    expect(switchedOn({ staticPages: true, languageWorkers: ['hi'], agentsWorker: false, pictures: false, entityFiles: false, monitorWorker: false })).toEqual(['staticPages', 'languageWorkers=hi']);
  });

  it('cannot be changed from the environment in a build for deployment', () => {
    for (const host of ['DEPLOY_TARGET', 'WORKERS_CI', 'CF_PAGES', 'VERCEL', 'VERCEL_ENV']) expect(() => switches({ [host]: host === 'DEPLOY_TARGET' ? 'cloudflare' : '1', SITE_SWITCHES: 'staticPages' }), host).toThrow(/a deployment is built with the switches committed/);
    expect(switches({ DEPLOY_TARGET: 'cloudflare' })).toEqual(SWITCHES);
  });
});
