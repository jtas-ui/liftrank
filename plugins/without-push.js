// expo-notifications adds the push entitlement, which a free Apple account cannot sign.
// LiftRank only schedules local notifications (the rest timer), and those need no entitlement.
const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = function withoutPush(config) {
  return withEntitlementsPlist(config, (mod) => {
    delete mod.modResults['aps-environment'];
    return mod;
  });
};
