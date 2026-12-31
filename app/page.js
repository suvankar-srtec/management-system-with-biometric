import PublicHomepage from './components/PublicHomepage';
import {redirect} from 'next/navigation';
const title='Membership & Attendance Management Software | ENACSYS';
const description='ENACSYS simplifies membership management, biometric and QR attendance, renewals, payments, employee management and multi-branch operations in one platform.';
export const metadata={
 title,description,
 alternates:{canonical:'https://enacsys.in/'},
 openGraph:{title,description,url:'https://enacsys.in/',siteName:'ENACSYS',type:'website'},
 twitter:{card:'summary',title,description}
};
export default async function Home({searchParams}){const params=await searchParams;if(params?.setup==='1')redirect('/login?setup=1');return <PublicHomepage/>;}
