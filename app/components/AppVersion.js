import {APP_VERSION} from '../../lib/app-version.mjs';
export default function AppVersion(){return <span className="app-version" data-app-version={APP_VERSION}>Version {APP_VERSION}</span>;}
