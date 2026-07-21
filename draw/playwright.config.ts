import {defineConfig, devices} from '@playwright/test';

const port = 15176;

export default defineConfig({
    testDir: './e2e',
    outputDir: '../test-results/tessellations-studio',
    fullyParallel: false,
    retries: 0,
    reporter: 'line',
    use: {
        baseURL: `http://127.0.0.1:${port}`,
        trace: 'retain-on-failure',
    },
    webServer: {
        command: `pnpm dev --port ${port}`,
        url: `http://127.0.0.1:${port}`,
        reuseExistingServer: false,
        timeout: 30_000,
    },
    projects: [
        {
            name: 'chromium',
            use: {...devices['Desktop Chrome']},
        },
    ],
});
