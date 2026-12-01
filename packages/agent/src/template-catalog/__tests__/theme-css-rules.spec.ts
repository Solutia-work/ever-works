import { WEB_TEMPLATE_CUSTOMIZATION_PROMPT } from '../customization-prompts/web-template.prompt';
import {
    checkThemeCss,
    findForbiddenThemeDirective,
    FORBIDDEN_THEME_AT_RULES,
    stripCssComments,
} from '../theme-css-rules';

const FORBIDDEN_EXAMPLES: Array<[string, string]> = [
    ['@apply', '.a { @apply font-bold; }'],
    ['@tailwind', '@tailwind utilities;'],
    ['@theme', '@theme { --color-x: red; }'],
    ['@source', '@source "../x";'],
    ['@reference', '@reference "../app.css";'],
    ['@plugin', '@plugin "x";'],
    ['@config', '@config "../tailwind.config.js";'],
    ['@utility', '@utility tab-4 { tab-size: 4; }'],
    ['@custom-variant', '@custom-variant dark (&:is(.dark *));'],
    ['@variant', '@variant dark { color: red; }'],
];

// Same shape as the ticket 03 + 04 artifact: a token override, and motion that is
// opted into with prefers-reduced-motion: no-preference.
const REFERENCE_THEME_CSS = `
/* Ticket 04: muted-foreground override for AA contrast in light mode. */
:root {
  --color-muted-foreground: #636b78;
}

@keyframes ew-fade-up {
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
}

@media (prefers-reduced-motion: no-preference) {
  [data-component="hero"] [data-part="title"] {
    animation: ew-fade-up 450ms ease-out both;
  }
  [data-component="features"] [data-component="feature-card"] {
    animation: ew-fade-up 500ms ease-out backwards;
  }
  [data-component="feature-card"]:hover {
    transform: translateY(-6px);
  }
}
`;

describe('forbidden Tailwind directives', () => {
    it.each(FORBIDDEN_EXAMPLES)('rejects %s used in code', (_name, css) => {
        expect(findForbiddenThemeDirective(css)).not.toBeNull();
        const violations = checkThemeCss(css);
        expect(violations.map((v) => v.rule)).toContain('forbidden-directive');
    });

    it('covers every directive in the pipeline list', () => {
        const names = ['apply', 'tailwind', 'theme', 'source', 'reference', 'plugin', 'config', 'utility', 'custom-variant', 'variant'];
        for (const name of names) {
            expect(FORBIDDEN_THEME_AT_RULES.test(`@${name} x;`)).toBe(true);
        }
    });

    it('ignores a directive named only inside a CSS comment', () => {
        const css = '/* note: @apply font-bold is only an example here */\n.a { color: red; }';
        expect(findForbiddenThemeDirective(css)).toBeNull();
        expect(checkThemeCss(css)).toEqual([]);
    });

    it('still rejects a directive that appears after a comment', () => {
        const css = '/* header */\n.a { color: red; }\n@apply font-bold;';
        expect(findForbiddenThemeDirective(css)).toBe('@apply');
    });

    it('does not match standard at-rules the pipeline allows', () => {
        const css = '@media (min-width: 40rem) { .a { color: red; } }\n@supports (display: grid) { .b { display: grid; } }\n@import url("https://fonts.example/x.css");';
        expect(findForbiddenThemeDirective(css)).toBeNull();
    });
});

describe('reduced-motion guard for animations', () => {
    it('passes the reference theme.css', () => {
        expect(checkThemeCss(REFERENCE_THEME_CSS)).toEqual([]);
    });

    it('flags an animation outside the no-preference guard', () => {
        const css = '.hero { animation: fade 1s ease-out; }';
        expect(checkThemeCss(css)).toEqual([
            { rule: 'unguarded-animation', detail: 'animation: fade 1s ease-out' },
        ]);
    });

    it('flags animation-name outside the guard', () => {
        const violations = checkThemeCss('.hero { animation-name: fade; }');
        expect(violations.map((v) => v.rule)).toEqual(['unguarded-animation']);
    });

    it('does not flag animation: none', () => {
        expect(checkThemeCss('.hero { animation: none; }')).toEqual([]);
    });

    it('does not flag a keyframes definition on its own', () => {
        expect(checkThemeCss('@keyframes fade { from { opacity: 0; } to { opacity: 1; } }')).toEqual([]);
    });

    it('does not flag animation-delay or animation-duration without the shorthand', () => {
        expect(checkThemeCss('.a { animation-delay: 80ms; animation-duration: 500ms; }')).toEqual([]);
    });

    it('removes guard blocks with nested braces and still checks what follows', () => {
        const css = `
@media (prefers-reduced-motion: no-preference) {
  .a { animation: spin 1s; }
  .b { color: red; }
}
.after { animation: spin 1s; }
`;
        const violations = checkThemeCss(css);
        expect(violations).toHaveLength(1);
        expect(violations[0].rule).toBe('unguarded-animation');
        expect(violations[0].detail).toContain('spin');
    });

    it('ignores an animation mentioned only inside a comment', () => {
        expect(checkThemeCss('/* animation: spin 1s is an old idea */ .a { color: red; }')).toEqual([]);
    });
});

describe('web-template prompt motion example', () => {
    it('the motion example in the prompt passes the theme.css rules', () => {
        const prompt = WEB_TEMPLATE_CUSTOMIZATION_PROMPT;
        const start = prompt.indexOf('@keyframes ew-fade-up');
        const end = prompt.indexOf('\n\nMotion rules:');
        expect(start).toBeGreaterThan(-1);
        expect(end).toBeGreaterThan(start);
        expect(checkThemeCss(prompt.slice(start, end))).toEqual([]);
    });
});

describe('stripCssComments', () => {
    it('removes block comments, including multi-line ones', () => {
        expect(stripCssComments('a /* x\n y */ b')).toBe('a  b');
    });
});
