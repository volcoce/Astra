#pragma once
#include <stdint.h>

typedef struct {
    double sun;
    double moon;
    double phase;
    double separation;
    int32_t aspect;
    int32_t orb;
    int32_t status;
} AstraSky;

AstraSky astra_sky_v1(int64_t unix_ms);
