import './public.css';
import './login.css';
import './feedback.css';
import MessagePopup from './components/MessagePopup';
import LoadingOverlay from './components/LoadingOverlay';
import ConnectionRecovery from './components/ConnectionRecovery';
export const metadata={title:'Membership Management System',description:'Manage your organization team and members'};
export default function Layout({children}){return <html lang="en" data-gym-theme="true"><body suppressHydrationWarning><MessagePopup/><LoadingOverlay/><ConnectionRecovery/>{children}</body></html>;}
