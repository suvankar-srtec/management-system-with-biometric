import PublicHomepage from './components/PublicHomepage';
import {redirect} from 'next/navigation';
export const metadata={title:'Enacsys | Membership, attendance and teams',description:'A connected workflow for member registration, plans, biometric attendance and reporting.'};
export default async function Home({searchParams}){const params=await searchParams;if(params?.setup==='1')redirect('/login?setup=1');return <PublicHomepage/>;}
