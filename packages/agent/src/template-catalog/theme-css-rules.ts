/**
 * Pure rules for the one stylesheet a template customization run may ship
 * (`apps/web/src/styles/theme.css`). Kept free of git, filesystem and AI-provider
 * dependencies so the rules can be tested directly.
 */

/** Tailwind directives that break the build when used in theme.css. */
export const FORBIDDEN_THEME_AT_RULES =
    /@(?:apply|tailwind|theme|source|reference|plugin|config|utility|custom-variant|variant)\b/i;

export type ThemeCssViolationRule = 'forbidden-directive' | 'unguarded-animation';

export interface ThemeCssViolation {
    rule: ThemeCssViolationRule;
    detail: string;
}

/** Remove CSS comments. Tailwind ignores them, so a directive named inside one is harmless. */
export function stripCssComments(css: string): string {
    return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** First forbidden Tailwind directive in the stylesheet (comments ignored), or null. */
export function findForbiddenThemeDirective(css: string): string | null {
    const match = FORBIDDEN_THEME_AT_RULES.exec(stripCssComments(css));
    return match ? match[0] : null;
}

const MOTION_GUARD = /@media\s*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)\s*\{/gi;

/**
 * Remove every `@media (prefers-reduced-motion: no-preference) { … }` block,
 * matching nested braces. What remains applies to every visitor, so any
 * animation left in it has no reduced-motion opt-out.
 */
function removeMotionGuardedBlocks(css: string): string {
    let out = '';
    let cursor = 0;
    MOTION_GUARD.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = MOTION_GUARD.exec(css)) !== null) {
        out += css.slice(cursor, match.index);
        let depth = 1;
        let i = MOTION_GUARD.lastIndex;
        while (i < css.length && depth > 0) {
            if (css[i] === '{') depth++;
            else if (css[i] === '}') depth--;
            i++;
        }
        cursor = i;
        MOTION_GUARD.lastIndex = i;
    }
    return out + css.slice(cursor);
}

/** An `animation` or `animation-name` declaration. `animation-delay` etc. do not match. */
const ANIMATION_DECLARATION = /\banimation(?:-name)?\s*:\s*([^;}]*)/gi;

/**
 * Check a theme.css against the customization rules.
 *
 * - `forbidden-directive`: a Tailwind directive that would break the build. The
 *   customization pipeline rejects the whole run for this.
 * - `unguarded-animation`: an animation applied outside a
 *   `prefers-reduced-motion: no-preference` block. It builds, so the pipeline only
 *   reports it.
 */
export function checkThemeCss(css: string): ThemeCssViolation[] {
    const violations: ThemeCssViolation[] = [];
    const visible = stripCssComments(css);

    const directive = findForbiddenThemeDirective(css);
    if (directive) {
        violations.push({ rule: 'forbidden-directive', detail: directive });
    }

    const unguarded = stripCssComments(removeMotionGuardedBlocks(visible));
    for (const match of unguarded.matchAll(ANIMATION_DECLARATION)) {
        const value = match[1].trim();
        if (value !== '' && value !== 'none') {
            violations.push({ rule: 'unguarded-animation', detail: match[0].trim() });
        }
    }
    return violations;
}
