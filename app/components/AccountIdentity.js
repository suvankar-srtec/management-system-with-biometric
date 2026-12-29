import styles from './AccountIdentity.module.css';
import {accountRoleLabel} from '../../lib/account-role-label.mjs';
export default function AccountIdentity({user={},name=''}){
 const displayName=user.name?.trim()||name.trim()||user.userId||'Account';
 return <span className={styles.identity} data-account-identity=""><strong>{displayName}</strong><small><span>{accountRoleLabel(user)}</span>{user.userId&&<><span aria-hidden="true"> · </span><span>{user.userId}</span></>}</small></span>;
}
