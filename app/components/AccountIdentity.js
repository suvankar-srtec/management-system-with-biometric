import styles from './AccountIdentity.module.css';
export default function AccountIdentity({user={},name=user.name||'Account'}){
 return <span className={styles.identity}><strong>{user.gymName||(user.role==='superadmin'?'Platform':'Organization')}</strong><small>{name}{user.userId&&<> · {user.userId}</>}</small></span>;
}
