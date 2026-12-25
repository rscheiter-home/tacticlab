/**
 * App-wide product configuration. Change APP_NAME here to rebrand;
 * app.json holds the native display name and bundle identifier.
 */
export const APP_NAME = 'TacticLab';

export const LICHESS_TRAINING_URL = 'https://lichess.org/training/';

/** Source of this app, offered under the GPL (docs/LICENSES.md). */
export const SOURCE_URL = 'https://github.com/rscheiter-home/tacticlab';

/** Google Play requires a link to the policy inside the app. */
export const PRIVACY_URL = `${SOURCE_URL}/blob/master/PRIVACY.md`;

/** Version of the progress export format (see docs/ARCHITECTURE.md#export-format). */
export const EXPORT_FORMAT = 'tacticlab-progress';
export const EXPORT_VERSION = 1;
