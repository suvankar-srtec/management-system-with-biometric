import {cookies} from 'next/headers';
import AppEntry from '../components/AppEntry';
export const metadata={title:'Login | Enacsys'};
export default async function Login(){
 const hasSession=!!(await cookies()).get('session')?.value;
 return <AppEntry hasSession={hasSession}/>;
}
