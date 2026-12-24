import {normalizeOrganizationTheme} from './organization-theme-options.mjs';
import {companyColorScheme,colorSchemeTheme} from './organization-color-schemes.mjs';
// Older saved design names resolve to palettes too. Logo pixels never affect layout.
export function organizationTheme(_pixels,selection='default'){
 return colorSchemeTheme(companyColorScheme(normalizeOrganizationTheme(selection)));
}
