import contextlib
import os
import platform
import re
import subprocess
import sys

USERNAME_RE = re.compile(r'^[a-zA-Z_][a-zA-Z0-9_-]*[$]?$')


def check_windows_admin(user, password):
    import win32con
    import win32security

    domain = os.environ.get('USERDOMAIN', '.')
    h_user = None
    linked_token = None
    impersonating = False
    try:
        h_user = win32security.LogonUser(
            user,
            domain,
            password,
            win32con.LOGON32_LOGON_INTERACTIVE,
            win32con.LOGON32_PROVIDER_DEFAULT,
        )
        token_to_check = h_user
        try:
            elevation_type = win32security.GetTokenInformation(
                h_user, win32security.TokenElevationType
            )
            # TokenElevationTypeLimited (3): check linked elevated token under UAC
            if elevation_type == 3:
                linked_token = win32security.GetTokenInformation(
                    h_user, win32security.TokenLinkedToken
                )
                token_to_check = linked_token
        except win32security.error:
            pass

        admin_sid = win32security.CreateWellKnownSid(
            win32security.WinBuiltinAdministratorsSid, None
        )
        win32security.ImpersonateLoggedOnUser(token_to_check)
        impersonating = True
        return bool(win32security.CheckTokenMembership(None, admin_sid))
    except win32security.error:
        return False
    finally:
        if impersonating:
            with contextlib.suppress(win32security.error):
                win32security.RevertToSelf()
        if linked_token is not None:
            linked_token.Close()
        if h_user is not None:
            h_user.Close()


def check_linux_sudo(user, password):
    import getpass
    import pwd

    if not USERNAME_RE.match(user):
        return False

    try:
        pwd.getpwnam(user)
    except KeyError:
        return False

    cur_user = getpass.getuser()
    if cur_user == 'root' and user != 'root':
        cmd = ['su', '-s', '/bin/sh', user, '-c', 'sudo -S -v -k']
    elif user == cur_user or user == 'root' or cur_user == 'root':
        cmd = ['sudo', '-S', '-v', '-k']
    else:
        return False

    input_bytes = (
        password.encode('utf-8') if isinstance(password, str) else password
    ) + b'\n'
    # Keep PIPE instead of capture_output=True for Python 3.6 compatibility
    proc = subprocess.run(  # noqa: UP022
        cmd,
        input=input_bytes,
        stderr=subprocess.PIPE,
        stdout=subprocess.PIPE,
    )
    return proc.returncode == 0


try:
    if len(sys.argv) < 3:
        print(False)
        sys.exit(0)

    target_user = sys.argv[1]
    target_password = sys.argv[2]
    is_privileged = False

    if platform.system() == 'Windows':
        is_privileged = check_windows_admin(target_user, target_password)
    elif platform.system() == 'Linux':
        is_privileged = check_linux_sudo(target_user, target_password)

    print(is_privileged)
except Exception:
    # Always output something valid for JS
    print(False)
