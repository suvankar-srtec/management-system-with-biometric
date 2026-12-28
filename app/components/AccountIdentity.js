import styles from './AccountIdentity.module.css';
import {accountRoleLabel} from '../../lib/account-role-label.mjs';
export default function AccountIdentity({user={}}){
 return <span className={styles.identity} data-account-identity=""><strong>{accountRoleLabel(user)}</strong><small>{user.userId||''}</small></span>;
}
