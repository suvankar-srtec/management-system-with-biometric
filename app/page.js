import {cookies} from 'next/headers';
import AppEntry from './components/AppEntry';
export default async function Home(){
 const hasSession=!!(await cookies()).get('session')?.value;
 return <AppEntry hasSession={hasSession}/>;
}
