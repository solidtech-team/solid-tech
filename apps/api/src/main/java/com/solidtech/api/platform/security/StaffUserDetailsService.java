package com.solidtech.api.platform.security;

import com.solidtech.api.staff.StaffService;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Component;

/** Loads a staff account for sign-in through the staff module's public service. */
@Component
class StaffUserDetailsService implements UserDetailsService {

    private final StaffService staffService;

    StaffUserDetailsService(StaffService staffService) {
        this.staffService = staffService;
    }

    @Override
    public UserDetails loadUserByUsername(String username) {
        return staffService
                .findLogin(username)
                .map(login ->
                        new StaffPrincipal(
                                login.id(),
                                login.fullName(),
                                login.username(),
                                login.passwordHash(),
                                login.role(),
                                login.active(),
                                login.mustChangePassword()))
                .orElseThrow(() -> new UsernameNotFoundException("No such staff account"));
    }
}
