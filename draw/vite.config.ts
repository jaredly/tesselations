import {defineConfig} from 'vite';

export default defineConfig(({mode}) => {
    if (mode === 'web') {
        return {
            base: './',
            build: {
                outDir: 'dist-web',
            },
        };
    }

    return {
        build: {
            emptyOutDir: false,
            lib: {
                entry: 'src/index.ts',
                formats: ['es'],
                fileName: () => 'index.js',
            },
            rollupOptions: {
                external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', 'tessellations'],
            },
        },
    };
});
