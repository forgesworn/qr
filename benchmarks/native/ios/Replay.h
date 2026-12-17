#include <stdint.h>

typedef struct Replay Replay;
Replay * _Nonnull qr_new(void);
int32_t qr_step(Replay * _Nonnull handle, uint32_t mode, uint32_t index);
void qr_free(Replay * _Nonnull handle);
