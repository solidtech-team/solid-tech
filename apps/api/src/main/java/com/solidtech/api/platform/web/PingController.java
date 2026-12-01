package com.solidtech.api.platform.web;

import com.solidtech.api.generated.api.PlatformApi;
import com.solidtech.api.generated.model.Ping;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

/** GET /api/v1/public/ping: implements the interface generated from contracts/openapi.yaml. */
@RestController
class PingController implements PlatformApi {

    @Override
    public ResponseEntity<Ping> ping() {
        return ResponseEntity.ok(new Ping().status("ok"));
    }
}
