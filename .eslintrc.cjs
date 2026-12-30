module.exports = {
    extends: ["eslint:recommended", "prettier"],
    parser: "@typescript-eslint/parser",
    plugins: ["@typescript-eslint", "solid", "prettier"],
    root: true,

    parserOptions: {
        ecmaVersion: 2021,
        sourceType: "module",
    },

    ignorePatterns: ["dist"],

    rules: {
        "prettier/prettier": ["error"],
        eqeqeq: ["error", "smart"],
        "no-unused-vars": [
            "error",
            {
                argsIgnorePattern: "^_",
                varsIgnorePattern: "^_",
                caughtErrorsIgnorePattern: "^_",
            },
        ],
    },

    overrides: [
        {
            files: [
                ".eslintrc.{js,cjs}",
                ".prettierrc.{js,cjs}",
                "vite.config.ts",
            ],
            env: {
                node: true,
            },
            parserOptions: {
                sourceType: "script",
            },
        },
        {
            files: ["web/**"],
            env: {
                browser: true,
            },
        },
        {
            files: ["**/*.worker.{js,cjs,ts}"],
            env: {
                worker: true,
            },
        },
        {
            files: ["**/*.{ts,tsx}"],
            extends: [
                "eslint:recommended",
                "plugin:@typescript-eslint/recommended",
                "plugin:solid/typescript",
                "plugin:solid/recommended",
                "prettier",
            ],
            rules: {
                "@typescript-eslint/no-explicit-any": "off",
                "no-unused-vars": "off",
                "@typescript-eslint/no-unused-vars": [
                    "warn",
                    {
                        argsIgnorePattern: "^_",
                        varsIgnorePattern: "^_",
                        caughtErrorsIgnorePattern: "^_",
                    },
                ],
            },
        },
        {
            // Texts of the page are in lang/, so that it can be translated.
            files: ["web/src/finder/**/*.tsx"],
            rules: {
                "no-restricted-syntax": [
                    "error",
                    ...[
                        "JSXText[value=/[A-Za-z]{2}/]",
                        "JSXAttribute[name.name=/^(title|placeholder|alt|label|name|why|tip|top|none|unit|aria-label|aria-valuetext|data-why|data-tip)$/] > Literal[value=/[A-Za-z]{2}/]",
                    ].map((selector) => ({
                        selector,
                        message: "Put this text into lang/en.ts.",
                    })),
                ],
            },
        },
    ],
}
